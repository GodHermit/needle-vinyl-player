#pragma once
#import <AudioToolbox/AudioToolbox.h>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>
#include "../core/pipeline.hpp"

/** `kind` is a FailureKind of src/lib/audio/failure.ts. */
struct Failure : std::runtime_error {
  Failure(std::string kind, const std::string& message) : std::runtime_error(message), kind(std::move(kind)) {}
  std::string kind;
};

/** An audio unit that talks to one device. Nothing calls back once it is destroyed. */
class Stream {
 public:
  Stream(const char* failure, AudioDeviceID device);
  virtual ~Stream();
  Stream(const Stream&) = delete;
  Stream& operator=(const Stream&) = delete;

  const AudioDeviceID device;

 protected:
  void check(OSStatus status, const char* what) const;
  template <class T>
  void set(AudioUnitPropertyID property, AudioUnitScope scope, AudioUnitElement element, const T& value, const char* what) {
    check(AudioUnitSetProperty(unit_, property, scope, element, &value, sizeof value), what);
  }
  void start();
  void stop();

  AudioUnit unit_ = nullptr;

 private:
  const char* const failure_;
};

/** Reads a device at its own sample rate, unchanged, into `pipeline` once there is one. */
class InputStream : public Stream {
 public:
  explicit InputStream(AudioDeviceID device);
  ~InputStream() override;
  void start(Pipeline& pipeline);

  double rate = 0;
  /** What the device sends; more than two are left out. */
  UInt32 channels = 0;

 private:
  static OSStatus callback(void*, AudioUnitRenderActionFlags*, const AudioTimeStamp*, UInt32, UInt32, AudioBufferList*);
  Pipeline* pipeline_ = nullptr;
  std::vector<float> samples_[2];
  std::unique_ptr<AudioBufferList, void (*)(void*)> buffers_{nullptr, free};
};

/** Plays a pipeline on a device, from the moment it is made until it is destroyed. */
class Output {
 public:
  explicit Output(AudioDeviceID device) : device(device) {}
  virtual ~Output() = default;
  /** What is on its way before the device gets it. */
  virtual double waitingSeconds() const { return 0; }
  /** The device has one speaker, which gets both sides. */
  virtual bool mono() const { return false; }

  const AudioDeviceID device;
};

/** The shortest way. Core Audio converts the sample rate only if the device has another one. */
class DirectOutput : public Output, private Stream {
 public:
  DirectOutput(AudioDeviceID device, Pipeline& pipeline);
  ~DirectOutput() override;
  bool mono() const override { return mono_; }

 private:
  static OSStatus callback(void*, AudioUnitRenderActionFlags*, const AudioTimeStamp*, UInt32, UInt32, AudioBufferList*);
  Pipeline& pipeline_;
  bool mono_ = false;
};

/** Through the part of macOS that can place the music around the listener. What it does is chosen in the sound menu. */
class SpatialOutput : public Output {
 public:
  /** `sides`: left and right come from beside the listener. Otherwise from in front, like two speakers. */
  SpatialOutput(AudioDeviceID device, Pipeline& pipeline, bool sides);
  ~SpatialOutput() override;
  double waitingSeconds() const override;

 private:
  void start();
  void stop();
  struct Player;
  std::unique_ptr<Player> player_;
};
