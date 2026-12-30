#pragma once
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <limits>
#include <vector>
#include "ring_buffer.hpp"
#include "spectrum.hpp"
#include "tone.hpp"

/** One writing and one reading thread, without locks. */
template <class T>
class Queue {
 public:
  /** `length` must be a power of two. */
  explicit Queue(uint64_t length) : items_(length) {}

  uint64_t room() const { return items_.size() - (written_.load(std::memory_order_relaxed) - read_.load(std::memory_order_acquire)); }
  uint64_t waiting() const { return written_.load(std::memory_order_acquire) - read_.load(std::memory_order_relaxed); }
  /** Before `pushed` / `popped`: the item that many places on. */
  T& ahead(uint64_t i) { return items_[(written_.load(std::memory_order_relaxed) + i) & (items_.size() - 1)]; }
  T& next(uint64_t i) { return items_[(read_.load(std::memory_order_relaxed) + i) & (items_.size() - 1)]; }
  void pushed(uint64_t n) { written_.store(written_.load(std::memory_order_relaxed) + n, std::memory_order_release); }
  void popped(uint64_t n) { read_.store(read_.load(std::memory_order_relaxed) + n, std::memory_order_release); }

 private:
  std::vector<T> items_;
  std::atomic<uint64_t> written_{0}, read_{0};
};

struct Stats {
  float left, right;
  bool buffering;
  double fillMs, lowestMs, highestMs;
  uint32_t underruns, overflows, recentres;
  /** Missing blocks of 10 ms before Needle, and gaps after it. */
  uint32_t lost, dropouts;
  /** Calls so far, to see that both devices are alive. */
  uint32_t inputs, outputs;
};

/**
 * Everything between the two devices: input → queue → ring buffer → level → tone → picture → volume.
 * Of volume, tone and buffer only the newest value counts, so they need no queue that could be full.
 * `input` and `output` are called by the audio threads of the two devices, the rest by one other thread.
 */
class Pipeline {
 public:
  Pipeline(double sampleRate, double bufferSeconds, const ToneSettings& tone)
      : rate(sampleRate), queue_(1 << 19), ring_(sampleRate, bufferSeconds), tone_(sampleRate, tone), wantedSeconds_(bufferSeconds), seconds_(bufferSeconds) {}

  const double rate;
  SpectrumTap spectrum;

  void input(const float* left, const float* right, int64_t count, double sampleTime) {
    inputs_.fetch_add(1, std::memory_order_relaxed);
    if (nextInput_ >= 0 && sampleTime - nextInput_ > 0.5) lostFrames_ += sampleTime - nextInput_;
    nextInput_ = sampleTime + double(count);
    lost_.store(uint32_t(std::lround(lostFrames_ / (rate / 100))), std::memory_order_relaxed);
    // Full only when the output has stood still for 10 seconds.
    if (queue_.room() < uint64_t(count)) return;
    for (int64_t i = 0; i < count; i++) queue_.ahead(i) = {left[i], right[i]};
    queue_.pushed(count);
  }

  void output(float* left, float* right, int64_t count, double sampleTime) {
    outputs_.fetch_add(1, std::memory_order_relaxed);
    obey();
    drain();
    // Another device counts from another number, but starts in silence, where a gap is not heard.
    if (nextOutput_ >= 0 && sampleTime - nextOutput_ > 0.5 && !ring_.buffering()) dropouts_.fetch_add(1, std::memory_order_relaxed);
    nextOutput_ = sampleTime + double(count);

    ring_.read(left, right, count);
    publish(left, right, count);
    tone_.process(left, right, count);
    spectrum.write(left, right, count);
    if (volume_.moving() || volume_.value() != 1) {
      for (int64_t i = 0; i < count; i++) {
        const double gain = volume_.next();
        left[i] = float(left[i] * gain);
        right[i] = float(right[i] * gain);
      }
    }
  }

  void setVolume(double gain) { wantedGain_.store(gain, std::memory_order_relaxed); }
  void setTone(const ToneSettings& tone) {
    for (size_t i = 0; i < BANDS.size(); i++) wantedBands_[i].store(tone.bands[i], std::memory_order_relaxed);
    wantedUntouched_.store(tone.untouched, std::memory_order_relaxed);
    wantedFiltered_.store(tone.filtered, std::memory_order_relaxed);
    // Whoever reads half of an older tone comes back for the rest because of this.
    tones_.fetch_add(1, std::memory_order_release);
  }
  void setBuffer(double seconds) { wantedSeconds_.store(seconds, std::memory_order_relaxed); }
  /** Another output device comes next: forget what is waiting and fill the buffer again. */
  void restart() { restart_.store(true, std::memory_order_release); }

  /** Levels and extremes since the last call. */
  Stats stats() {
    const double ms = 1000 / rate;
    const int64_t fill = fill_.load(std::memory_order_relaxed);
    const int64_t lowest = lowest_.exchange(NO_LOWEST), highest = highest_.exchange(-1);
    return {left_.exchange(0),
            right_.exchange(0),
            buffering_.load(std::memory_order_relaxed),
            double(fill) * ms,
            double(lowest == NO_LOWEST ? fill : lowest) * ms,
            double(highest < 0 ? fill : highest) * ms,
            underruns_.load(std::memory_order_relaxed),
            overflows_.load(std::memory_order_relaxed),
            recentres_.load(std::memory_order_relaxed),
            lost_.load(std::memory_order_relaxed),
            dropouts_.load(std::memory_order_relaxed),
            inputs_.load(std::memory_order_relaxed),
            outputs_.load(std::memory_order_relaxed)};
  }

 private:
  struct Frame {
    float left, right;
  };
  static constexpr int64_t NO_LOWEST = std::numeric_limits<int64_t>::max();
  static constexpr int64_t SLICE = 1024;

  void obey() {
    if (restart_.exchange(false, std::memory_order_acquire)) {
      ring_.hold();
      ring_.release();
    }
    if (const double gain = wantedGain_.load(std::memory_order_relaxed); gain != gain_)
      volume_.to(gain_ = gain, std::llround(rate * GAIN_RAMP_SECONDS));
    if (const double seconds = wantedSeconds_.load(std::memory_order_relaxed); seconds != seconds_)
      ring_.setTarget(seconds_ = seconds);
    if (const uint32_t tones = tones_.load(std::memory_order_acquire); tones != tonesSeen_) {
      tonesSeen_ = tones;
      ToneSettings tone;
      for (size_t i = 0; i < BANDS.size(); i++) tone.bands[i] = wantedBands_[i].load(std::memory_order_relaxed);
      tone.untouched = wantedUntouched_.load(std::memory_order_relaxed);
      tone.filtered = wantedFiltered_.load(std::memory_order_relaxed);
      tone_.set(tone);
    }
  }

  void drain() {
    float left[SLICE], right[SLICE];
    for (uint64_t waiting = queue_.waiting(); waiting > 0;) {
      const uint64_t count = std::min<uint64_t>(waiting, SLICE);
      for (uint64_t i = 0; i < count; i++) {
        const Frame& frame = queue_.next(i);
        left[i] = frame.left;
        right[i] = frame.right;
      }
      queue_.popped(count);
      ring_.write(left, right, int64_t(count));
      waiting -= count;
    }
  }

  void publish(const float* left, const float* right, int64_t count) {
    float l = 0, r = 0;
    for (int64_t i = 0; i < count; i++) {
      l = std::max(l, std::fabs(left[i]));
      r = std::max(r, std::fabs(right[i]));
    }
    raise(left_, l);
    raise(right_, r);
    raise(highest_, ring_.highestFill);
    for (int64_t seen = lowest_.load(); ring_.lowestFill < seen && !lowest_.compare_exchange_weak(seen, ring_.lowestFill);) {}
    ring_.resetExtremes();
    fill_.store(ring_.fill(), std::memory_order_relaxed);
    buffering_.store(ring_.buffering(), std::memory_order_relaxed);
    underruns_.store(ring_.underruns, std::memory_order_relaxed);
    overflows_.store(ring_.overflows, std::memory_order_relaxed);
    recentres_.store(ring_.recentres, std::memory_order_relaxed);
  }

  template <class T>
  static void raise(std::atomic<T>& highest, T value) {
    for (T seen = highest.load(); value > seen && !highest.compare_exchange_weak(seen, value);) {}
  }

  Queue<Frame> queue_;
  RingBuffer ring_;
  Tone tone_;
  Ramp volume_{0};
  std::atomic<double> wantedGain_{0}, wantedSeconds_, wantedUntouched_{1}, wantedFiltered_{0};
  std::array<std::atomic<double>, BANDS.size()> wantedBands_{};
  std::atomic<uint32_t> tones_{0};
  std::atomic<bool> restart_{false};
  /** The values already obeyed. */
  double gain_ = 0, seconds_;
  uint32_t tonesSeen_ = 0;
  double nextInput_ = -1, nextOutput_ = -1, lostFrames_ = 0;
  std::atomic<float> left_{0}, right_{0};
  std::atomic<int64_t> fill_{0}, lowest_{NO_LOWEST}, highest_{-1};
  std::atomic<bool> buffering_{true};
  std::atomic<uint32_t> underruns_{0}, overflows_{0}, recentres_{0}, lost_{0}, dropouts_{0}, inputs_{0}, outputs_{0};
};
