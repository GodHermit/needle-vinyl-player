#import "hardware.hpp"
#import <Foundation/Foundation.h>
#include <unistd.h>

namespace hardware {

static std::string text(AudioObjectID object, AudioObjectPropertySelector selector) {
  NSString* value = CFBridgingRelease(get<CFStringRef>(object, selector, nullptr));
  return value.UTF8String ?: "";
}

static std::vector<AudioObjectID> list(AudioObjectID object, AudioObjectPropertySelector selector,
                                       AudioObjectPropertyScope scope = kAudioObjectPropertyScopeGlobal) {
  const auto where = address(selector, scope);
  UInt32 size = 0;
  if (AudioObjectGetPropertyDataSize(object, &where, 0, nullptr, &size) != noErr) return {};
  std::vector<AudioObjectID> ids(size / sizeof(AudioObjectID));
  if (ids.empty() || AudioObjectGetPropertyData(object, &where, 0, nullptr, &size, ids.data()) != noErr) return {};
  // A device may have gone between the two questions.
  ids.resize(size / sizeof(AudioObjectID));
  return ids;
}

static std::vector<AudioObjectID> all() { return list(kAudioObjectSystemObject, kAudioHardwarePropertyDevices); }

static bool has(AudioDeviceID device, AudioObjectPropertyScope scope) {
  return !list(device, kAudioDevicePropertyStreams, scope).empty();
}

std::vector<Device> devices() {
  std::vector<Device> found;
  for (const auto id : all()) {
    if (get<UInt32>(id, kAudioDevicePropertyIsHidden, 0) != 0) continue;
    const UInt32 code = CFSwapInt32HostToBig(get<UInt32>(id, kAudioDevicePropertyTransportType, 0));
    found.push_back({uid(id), text(id, kAudioObjectPropertyName), std::string(reinterpret_cast<const char*>(&code), 4),
                     has(id, kAudioObjectPropertyScopeInput), has(id, kAudioObjectPropertyScopeOutput)});
  }
  return found;
}

std::string uid(AudioDeviceID device) { return text(device, kAudioDevicePropertyDeviceUID); }

AudioDeviceID find(const std::string& wanted) {
  for (const auto id : all())
    if (uid(id) == wanted) return id;
  return kAudioObjectUnknown;
}

AudioDeviceID defaultOutput() {
  return get<AudioDeviceID>(kAudioObjectSystemObject, kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectUnknown);
}

bool alive(AudioDeviceID device) { return get<UInt32>(device, kAudioDevicePropertyDeviceIsAlive, 0) != 0; }

double sampleRate(AudioDeviceID device) { return get<Float64>(device, kAudioDevicePropertyNominalSampleRate, 0); }

double outputLatencySeconds(AudioDeviceID device) {
  constexpr auto scope = kAudioObjectPropertyScopeOutput;
  UInt32 frames = 0;
  const AudioObjectPropertySelector parts[] = {kAudioDevicePropertyLatency, kAudioDevicePropertySafetyOffset,
                                               kAudioDevicePropertyBufferFrameSize};
  for (const auto part : parts)
    frames += get<UInt32>(device, part, 0, scope);
  const auto streams = list(device, kAudioDevicePropertyStreams, scope);
  if (!streams.empty()) frames += get<UInt32>(streams[0], kAudioStreamPropertyLatency, 0);
  const double rate = sampleRate(device);
  return rate > 0 ? frames / rate : 0;
}

bool taken(AudioDeviceID device) {
  const pid_t owner = get<pid_t>(device, kAudioDevicePropertyHogMode, -1);
  return owner != -1 && owner != getpid();
}

Watch::Watch(std::function<void()> changed)
    : queue_(dispatch_queue_create("needle.devices", DISPATCH_QUEUE_SERIAL)),
      block_(^(UInt32, const AudioObjectPropertyAddress*) { changed(); }) {
  add(kAudioObjectSystemObject, kAudioHardwarePropertyDevices);
  add(kAudioObjectSystemObject, kAudioHardwarePropertyDefaultOutputDevice);
  permanent_ = listeners_.size();
}

Watch::~Watch() {
  remove(0);
  // One may still be on its way.
  dispatch_sync(queue_, ^{
  });
}

void Watch::follow(AudioDeviceID input, AudioDeviceID output) {
  remove(permanent_);
  for (const auto device : {input, output}) {
    if (device == kAudioObjectUnknown) continue;
    add(device, kAudioDevicePropertyDeviceIsAlive);
    add(device, kAudioDevicePropertyNominalSampleRate);
  }
}

void Watch::add(AudioObjectID object, AudioObjectPropertySelector selector) {
  const auto where = address(selector);
  if (AudioObjectAddPropertyListenerBlock(object, &where, queue_, block_) == noErr) listeners_.push_back({object, where});
}

void Watch::remove(size_t keep) {
  while (listeners_.size() > keep) {
    const auto& last = listeners_.back();
    AudioObjectRemovePropertyListenerBlock(last.object, &last.address, queue_, block_);
    listeners_.pop_back();
  }
}

}  // namespace hardware
