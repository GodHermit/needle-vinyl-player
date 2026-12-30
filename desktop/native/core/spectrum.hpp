#pragma once
#include <atomic>
#include <cmath>
#include <complex>
#include <cstdint>
#include <vector>

/**
 * The loudness of each frequency, as an AnalyserNode of the browser would show it (Blackman window,
 * no smoothing). The audio thread only copies samples; the work is done by whoever asks.
 */
class SpectrumTap {
 public:
  static constexpr int64_t SIZE = 4096;

  SpectrumTap() : left_(LENGTH), right_(LENGTH), window_(SIZE), data_(SIZE) {
    for (int64_t i = 0; i < SIZE; i++) {
      const double x = 2 * M_PI * double(i) / SIZE;
      window_[i] = 0.42 - 0.5 * std::cos(x) + 0.08 * std::cos(2 * x);
    }
  }

  /** Audio thread. */
  void write(const float* left, const float* right, int64_t count) {
    int64_t at = written_.load(std::memory_order_relaxed);
    for (int64_t i = 0; i < count; i++, at++) {
      left_[at % LENGTH] = left[i];
      right_[at % LENGTH] = right[i];
    }
    written_.store(at, std::memory_order_release);
  }

  /** Any other thread. `delay` frames ago, because the output needs that long to play the sound. */
  void read(int64_t delay, float* left, float* right) {
    const int64_t end = written_.load(std::memory_order_acquire) - std::min(delay, LENGTH / 2);
    // Both channels in one transform: one is the real part, the other the imaginary part.
    for (int64_t i = 0; i < SIZE; i++) {
      const int64_t at = end - SIZE + i;
      data_[i] = at < 0 ? 0 : std::complex<double>(left_[at % LENGTH], right_[at % LENGTH]) * window_[i];
    }
    transform();
    for (int64_t k = 0; k < SIZE / 2; k++) {
      const auto a = data_[k], b = std::conj(data_[(SIZE - k) % SIZE]);
      left[k] = decibels(std::abs(a + b) / 2);
      right[k] = decibels(std::abs(a - b) / 2);
    }
  }

 private:
  /** Over a second at every usual rate, and far more than one reading takes. */
  static constexpr int64_t LENGTH = 1 << 18;

  static float decibels(double magnitude) { return float(20 * std::log10(magnitude / SIZE)); }

  void transform() {
    for (int64_t i = 1, j = 0; i < SIZE; i++) {
      int64_t bit = SIZE >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) std::swap(data_[i], data_[j]);
    }
    for (int64_t length = 2; length <= SIZE; length <<= 1) {
      const auto step = std::polar(1.0, -2 * M_PI / double(length));
      for (int64_t start = 0; start < SIZE; start += length) {
        std::complex<double> w = 1;
        for (int64_t k = 0; k < length / 2; k++, w *= step) {
          const auto a = data_[start + k], b = data_[start + k + length / 2] * w;
          data_[start + k] = a + b;
          data_[start + k + length / 2] = a - b;
        }
      }
    }
  }

  std::vector<float> left_, right_;
  std::vector<double> window_;
  std::vector<std::complex<double>> data_;
  std::atomic<int64_t> written_{0};
};
