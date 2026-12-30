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

/** Plays `pipeline` on a device. Core Audio converts the sample rate only if the device has another one. */
class OutputStream : public Stream {
 public:
  OutputStream(AudioDeviceID device, Pipeline& pipeline);
  ~OutputStream() override;

 private:
  static OSStatus callback(void*, AudioUnitRenderActionFlags*, const AudioTimeStamp*, UInt32, UInt32, AudioBufferList*);
  Pipeline& pipeline_;
  /** The device has one speaker, which gets both sides. */
  bool mono_ = false;
};
