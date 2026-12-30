#pragma once
#import <CoreAudio/CoreAudio.h>
#include <functional>
#include <string>
#include <vector>

/** Questions to Core Audio, with a fallback instead of an error when a device cannot answer. */
namespace hardware {

struct Device {
  std::string uid, name;
  /** Four letters, such as "usb " or "blue". */
  std::string transport;
  bool input, output;
};

inline AudioObjectPropertyAddress address(AudioObjectPropertySelector selector,
                                          AudioObjectPropertyScope scope = kAudioObjectPropertyScopeGlobal) {
  return {selector, scope, kAudioObjectPropertyElementMain};
}

template <class T>
T get(AudioObjectID object, AudioObjectPropertySelector selector, T fallback,
      AudioObjectPropertyScope scope = kAudioObjectPropertyScopeGlobal) {
  const auto where = address(selector, scope);
  T value = fallback;
  UInt32 size = sizeof value;
  return AudioObjectGetPropertyData(object, &where, 0, nullptr, &size, &value) == noErr ? value : fallback;
}

std::vector<Device> devices();
/** kAudioObjectUnknown when it is not connected. */
AudioDeviceID find(const std::string& uid);
std::string uid(AudioDeviceID device);
AudioDeviceID defaultOutput();
bool alive(AudioDeviceID device);
double sampleRate(AudioDeviceID device);
/** From the moment a frame is handed over until it is heard. */
double outputLatencySeconds(AudioDeviceID device);
/** Another app has the device for itself. */
bool taken(AudioDeviceID device);

/** Calls back, on a thread of its own, when devices come, go or change, or the default output does. */
class Watch {
 public:
  explicit Watch(std::function<void()> changed);
  ~Watch();
  /** Also tells about these two; kAudioObjectUnknown for none. */
  void follow(AudioDeviceID input, AudioDeviceID output);

 private:
  void add(AudioObjectID object, AudioObjectPropertySelector selector);
  void remove(size_t keep);
  struct Listener {
    AudioObjectID object;
    AudioObjectPropertyAddress address;
  };
  dispatch_queue_t queue_;
  AudioObjectPropertyListenerBlock block_;
  std::vector<Listener> listeners_;
  size_t permanent_ = 0;
};

}  // namespace hardware
