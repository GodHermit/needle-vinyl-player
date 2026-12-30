#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>

constexpr double GAIN_RAMP_SECONDS = 0.03;

/** Goes to a new value in a straight line and ends exactly on it. */
class Ramp {
 public:
  explicit Ramp(double value) : value_(value), goal_(value) {}
  void to(double goal, int64_t frames) {
    goal_ = goal;
    left_ = std::max<int64_t>(1, frames);
    step_ = (goal - value_) / double(left_);
  }
  double next() {
    if (left_ > 0) value_ = --left_ == 0 ? goal_ : value_ + step_;
    return value_;
  }
  void skip(int64_t frames) {
    if (left_ == 0) return;
    left_ -= std::min(left_, frames);
    value_ = left_ == 0 ? goal_ : value_ + step_ * double(frames);
  }
  double value() const { return value_; }
  bool moving() const { return left_ > 0; }

 private:
  double value_, goal_, step_ = 0;
  int64_t left_ = 0;
};

/** The values of src/lib/audio/tone.ts. */
constexpr std::array<double, 10> BANDS = {55, 100, 180, 330, 600, 1100, 2000, 3600, 6500, 12000};
constexpr double BAND_Q = 1.6;

struct ToneSettings {
  /** dB for each band. */
  std::array<double, BANDS.size()> bands{};
  /** How much of the untouched and of the filtered sound is heard. Flat is 1 and 0. */
  double untouched = 1, filtered = 0;
};

/**
 * Bass to treble, like src/lib/audio/tone-control.ts: the peaking filters of the Web Audio
 * specification, with a way around them that leaves every sample as it was.
 */
class Tone {
 public:
  Tone(double sampleRate, const ToneSettings& settings)
      : rate_(sampleRate), untouched_(settings.untouched), filtered_(settings.filtered) {
    for (size_t i = 0; i < BANDS.size(); i++) {
      bands_[i].gain = Ramp(settings.bands[i]);
      update(i);
    }
  }

  void set(const ToneSettings& settings) {
    const auto frames = std::llround(rate_ * GAIN_RAMP_SECONDS);
    untouched_.to(settings.untouched, frames);
    filtered_.to(settings.filtered, frames);
    for (size_t i = 0; i < BANDS.size(); i++) bands_[i].gain.to(settings.bands[i], frames);
  }

  void process(float* left, float* right, int64_t count) {
    for (int64_t start = 0; start < count; start += STEP)
      processStep(left + start, right + start, std::min(STEP, count - start));
  }

 private:
  /** The filters follow a moving gain in steps this long. */
  static constexpr int64_t STEP = 32;

  struct Memory {
    double a = 0, b = 0;
  };
  struct Band {
    Ramp gain{0};
    double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
    Memory memory[2];
  };

  void processStep(float* left, float* right, int64_t count) {
    if (!untouched_.moving() && !filtered_.moving() && filtered_.value() == 0 && untouched_.value() == 1) {
      if (!resting_) {
        for (auto& band : bands_) band.memory[0] = band.memory[1] = {};
        resting_ = true;
      }
      for (auto& band : bands_) band.gain.skip(count);
      return;
    }
    // Coming from flat: the coefficients may be older than the gains.
    for (size_t i = 0; i < BANDS.size(); i++) {
      if (bands_[i].gain.moving() || resting_) {
        bands_[i].gain.skip(count);
        update(i);
      }
    }
    resting_ = false;
    for (int64_t i = 0; i < count; i++) {
      const double untouched = untouched_.next(), filtered = filtered_.next();
      left[i] = float(left[i] * untouched + filter(left[i], 0) * filtered);
      right[i] = float(right[i] * untouched + filter(right[i], 1) * filtered);
    }
  }

  double filter(double x, int channel) {
    for (auto& band : bands_) {
      Memory& m = band.memory[channel];
      const double y = band.b0 * x + m.a;
      m.a = band.b1 * x - band.a1 * y + m.b;
      m.b = band.b2 * x - band.a2 * y;
      x = y;
    }
    return x;
  }

  void update(size_t i) {
    Band& band = bands_[i];
    if (BANDS[i] >= rate_ / 2) return;
    const double a = std::pow(10, band.gain.value() / 40);
    const double w = 2 * M_PI * BANDS[i] / rate_;
    const double alpha = std::sin(w) / (2 * BAND_Q);
    const double a0 = 1 + alpha / a;
    band.b0 = (1 + alpha * a) / a0;
    band.b1 = band.a1 = -2 * std::cos(w) / a0;
    band.b2 = (1 - alpha * a) / a0;
    band.a2 = (1 - alpha / a) / a0;
  }

  const double rate_;
  Ramp untouched_, filtered_;
  std::array<Band, BANDS.size()> bands_;
  bool resting_ = false;
};
