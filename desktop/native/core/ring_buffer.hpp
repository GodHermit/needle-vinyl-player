#pragma once
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <vector>

// The values of src/lib/audio/constants.ts.
constexpr double BUFFER_CAPACITY_SECONDS = 3;
constexpr double EDGE_FADE_SECONDS = 0.005;
constexpr double CROSSFADE_SECONDS = 0.01;
constexpr double QUIET_SECONDS = 2;
constexpr double FILL_AVERAGE_SECONDS = 1;
constexpr double RECENTRE_TOLERANCE_SECONDS = 0.02;
constexpr float QUIET_PEAK = 0.00316227766f;  // -50 dBFS

/**
 * Stereo buffer between two clocks: src/lib/audio/ring-buffer.ts, line by line, where every rule is
 * explained. Both pass the same tests (ring-buffer.cases.ts). For one thread; nothing allocates
 * after the constructor.
 */
class RingBuffer {
 public:
  RingBuffer(double sampleRate, double targetSeconds)
      : capacity(frames(sampleRate, BUFFER_CAPACITY_SECONDS)),
        target(targetFrames(sampleRate, targetSeconds)),
        rate_(sampleRate),
        edgeFade_(frames(sampleRate, EDGE_FADE_SECONDS)),
        quietFrames_(frames(sampleRate, QUIET_SECONDS)),
        tolerance_(frames(sampleRate, RECENTRE_TOLERANCE_SECONDS)),
        averageFrames_(frames(sampleRate, FILL_AVERAGE_SECONDS)),
        crossfade_(frames(sampleRate, CROSSFADE_SECONDS)),
        crossed_(crossfade_),
        left_(capacity),
        right_(capacity),
        tailLeft_(crossfade_),
        tailRight_(crossfade_) {}

  const int64_t capacity;
  /** Fill in frames at which sound starts, and to which jumps return. */
  int64_t target;
  uint32_t underruns = 0, overflows = 0, recentres = 0;
  /** Smallest and largest fill since `resetExtremes`. */
  int64_t lowestFill = 0, highestFill = 0;

  int64_t fill() const { return size_; }
  bool buffering() const { return filling_; }

  void resetExtremes() { lowestFill = highestFill = size_; }

  void hold() {
    held_ = filling_ = true;
    ending_ = false;
    fade_ = 0;
    crossed_ = crossfade_;
    size_ = history_ = 0;
    resetExtremes();
  }

  void release() { held_ = false; }

  void setTarget(double seconds) {
    const int64_t previous = target;
    target = targetFrames(rate_, seconds);
    if (filling_) return;
    if (target < previous) {
      if (size_ > target) jump(size_ - target);
    } else if (size_ < target) {
      ending_ = true;
    }
  }

  void write(const float* left, const float* right, int64_t count) {
    for (int64_t start = 0; start < count; start += target)
      writeSlice(left + start, right + start, std::min(count - start, target));
  }

  void read(float* left, float* right, int64_t count) {
    if (filling_) {
      if (held_ || size_ < target) return silence(left, right, 0, count);
      if (size_ - target > tolerance_) move(size_ - target);
      filling_ = false;
      fade_ = 0;
      restartAverage();
      resetExtremes();
    }

    if (!ending_) {
      if (size_ < count + edgeFade_) {
        ending_ = true;
        underruns++;
      } else {
        updateAverage(count);
        recentreIfQuiet();
      }
    }

    for (int64_t i = 0; i < count; i++) {
      if (ending_ && (fade_ == 0 || size_ == 0)) {
        ending_ = false;
        filling_ = true;
        fade_ = 0;
        lowestFill = std::min(lowestFill, size_);
        return silence(left, right, i, count);
      }
      double l = left_[readIndex_], r = right_[readIndex_];
      if (crossed_ < crossfade_) {
        const double mix = mixAt(crossed_);
        l = tailLeft_[crossed_] * (1 - mix) + l * mix;
        r = tailRight_[crossed_] * (1 - mix) + r * mix;
        crossed_++;
      }
      if (ending_) fade_--;
      else if (fade_ < edgeFade_) fade_++;
      if (fade_ < edgeFade_) {
        const double gain = double(fade_) / double(edgeFade_);
        l *= gain;
        r *= gain;
      }
      left[i] = float(l);
      right[i] = float(r);
      move(1);
    }
    lowestFill = std::min(lowestFill, size_);
  }

 private:
  static int64_t frames(double rate, double seconds) { return std::llround(rate * seconds); }
  /** Never 0: `write` goes forward by it. */
  static int64_t targetFrames(double rate, double seconds) {
    return std::clamp<int64_t>(frames(rate, seconds), 1, frames(rate, BUFFER_CAPACITY_SECONDS) / 2);
  }
  static void silence(float* left, float* right, int64_t from, int64_t to) {
    std::fill(left + from, left + to, 0.f);
    std::fill(right + from, right + to, 0.f);
  }
  double mixAt(int64_t position) const { return double(position + 1) / double(crossfade_ + 1); }

  void writeSlice(const float* left, const float* right, int64_t count) {
    if (size_ + count > capacity) {
      const int64_t excess = size_ + count - target;
      if (filling_) {
        move(excess);
      } else {
        overflows++;
        jump(excess);
      }
    }
    int64_t index = (readIndex_ + size_) % capacity;
    for (int64_t i = 0; i < count; i++) {
      const float l = left[i], r = right[i];
      left_[index] = l;
      right_[index] = r;
      if (++index == capacity) index = 0;
      if (std::fabs(l) > QUIET_PEAK || std::fabs(r) > QUIET_PEAK) quietRun_ = 0;
      else quietRun_++;
    }
    size_ += count;
    history_ = std::min(history_, capacity - size_);
    highestFill = std::max(highestFill, size_);
  }

  void updateAverage(int64_t count) {
    fillSum_ += double(size_) * double(count);
    fillFrames_ += count;
    if (fillFrames_ < averageFrames_) return;
    averageFill_ = std::llround(fillSum_ / double(fillFrames_));
    fillSum_ = 0;
    fillFrames_ = 0;
  }

  void restartAverage() {
    averageFill_ = -1;
    fillSum_ = 0;
    fillFrames_ = 0;
  }

  void recentreIfQuiet() {
    if (quietRun_ < std::max(quietFrames_, size_)) return;
    if (crossed_ < crossfade_ || averageFill_ < 0) return;
    const int64_t distance = averageFill_ - target;
    if (std::abs(distance) <= tolerance_) return;
    if (2 * (size_ - distance) < target || size_ < crossfade_) return;
    if (distance < 0 && history_ < -distance) return;
    recentres++;
    quietRun_ = 0;
    jump(distance);
  }

  void move(int64_t count) {
    readIndex_ = (readIndex_ + count + capacity) % capacity;
    size_ -= count;
    history_ = std::min(history_ + count, capacity - size_);
  }

  void jump(int64_t count) {
    const int64_t pending = crossfade_ - crossed_;
    for (int64_t i = 0; i < crossfade_; i++) {
      const int64_t index = (readIndex_ + i) % capacity;
      double l = left_[index], r = right_[index];
      if (i < pending) {
        const int64_t from = crossed_ + i;
        const double mix = mixAt(from);
        l = tailLeft_[from] * (1 - mix) + l * mix;
        r = tailRight_[from] * (1 - mix) + r * mix;
      }
      tailLeft_[i] = float(l);
      tailRight_[i] = float(r);
    }
    crossed_ = 0;
    move(count);
    restartAverage();
  }

  const double rate_;
  const int64_t edgeFade_, quietFrames_, tolerance_, averageFrames_, crossfade_;
  int64_t readIndex_ = 0, size_ = 0, history_ = 0;
  bool filling_ = true, held_ = false, ending_ = false;
  int64_t fade_ = 0, crossed_, quietRun_ = 0;
  double fillSum_ = 0;
  int64_t fillFrames_ = 0, averageFill_ = -1;
  std::vector<float> left_, right_, tailLeft_, tailRight_;
};
