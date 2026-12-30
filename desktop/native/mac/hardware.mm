#import "hardware.hpp"
#import <AudioToolbox/AudioToolbox.h>
#import <Foundation/Foundation.h>
#include <algorithm>
#include <cmath>
#include <optional>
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

template <class T>
static bool set(AudioObjectID object, AudioObjectPropertySelector selector, T value,
                AudioObjectPropertyScope scope = kAudioObjectPropertyScopeGlobal) {
  const auto where = address(selector, scope);
  return AudioObjectSetPropertyData(object, &where, 0, nullptr, sizeof value, &value) == noErr;
}

bool claim(AudioDeviceID device, bool exclusive) {
  const auto mine = [&] { return get<pid_t>(device, kAudioDevicePropertyHogMode, -1) == getpid(); };
  // Setting it turns it over, whatever the value.
  if (mine() != exclusive) set(device, kAudioDevicePropertyHogMode, getpid());
  return mine() == exclusive;
}

bool canRunAt(AudioDeviceID device, double rate) {
  const auto where = address(kAudioDevicePropertyAvailableNominalSampleRates);
  UInt32 size = 0;
  if (AudioObjectGetPropertyDataSize(device, &where, 0, nullptr, &size) != noErr) return false;
  std::vector<AudioValueRange> ranges(size / sizeof(AudioValueRange));
  if (ranges.empty() || AudioObjectGetPropertyData(device, &where, 0, nullptr, &size, ranges.data()) != noErr) return false;
  return std::any_of(ranges.begin(), ranges.end(), [&](const auto& r) { return r.mMinimum <= rate && rate <= r.mMaximum; });
}

void setSampleRate(AudioDeviceID device, double rate) { set<Float64>(device, kAudioDevicePropertyNominalSampleRate, rate); }

void setDefaultOutput(AudioDeviceID device) {
  set(kAudioObjectSystemObject, kAudioHardwarePropertyDefaultOutputDevice, device);
}

/** Also works for devices that only have a volume for each side. */
constexpr auto VOLUME = kAudioHardwareServiceDeviceProperty_VirtualMainVolume;

double volume(AudioDeviceID device) {
  const auto where = address(VOLUME, kAudioObjectPropertyScopeOutput);
  Boolean settable = false;
  if (AudioObjectIsPropertySettable(device, &where, &settable) != noErr || !settable) return -1;
  return get<Float32>(device, VOLUME, -1, kAudioObjectPropertyScopeOutput);
}

void setVolume(AudioDeviceID device, double value) {
  set(device, VOLUME, Float32(std::clamp(value, 0., 1.)), kAudioObjectPropertyScopeOutput);
}

/** The device knows how loud each volume is, for both sides together or for each. */
static std::optional<double> convert(AudioDeviceID device, AudioObjectPropertySelector selector, double from) {
  for (const AudioObjectPropertyElement element : {0u, 1u}) {
    const AudioObjectPropertyAddress where = {selector, kAudioObjectPropertyScopeOutput, element};
    Float32 value = Float32(from);
    UInt32 size = sizeof value;
    if (AudioObjectGetPropertyData(device, &where, 0, nullptr, &size, &value) == noErr) return value;
  }
  return std::nullopt;
}

double volumeChangedBy(AudioDeviceID device, double decibels) {
  const double now = volume(device);
  if (const auto before = convert(device, kAudioDevicePropertyVolumeScalarToDecibels, now))
    if (const auto after = convert(device, kAudioDevicePropertyVolumeDecibelsToScalar, *before + decibels)) return *after;
  // As if half the volume were 12 dB quieter, like the slider of Needle.
  return now * std::pow(10, decibels / 40);
}

double decibelsBetween(AudioDeviceID device, double from, double to) {
  if (from == to) return 0;
  const auto before = convert(device, kAudioDevicePropertyVolumeScalarToDecibels, from);
  const auto after = convert(device, kAudioDevicePropertyVolumeScalarToDecibels, to);
  if (before && after) return *after - *before;
  return 40 * std::log10(std::max(to, 1e-6) / std::max(from, 1e-6));
}

Watch::Watch(std::function<void()> changed, std::function<void()> volumeChanged)
    : queue_(dispatch_queue_create("needle.devices", DISPATCH_QUEUE_SERIAL)),
      block_(^(UInt32, const AudioObjectPropertyAddress*) { changed(); }),
      volumeBlock_(^(UInt32, const AudioObjectPropertyAddress*) { volumeChanged(); }) {
  add(kAudioObjectSystemObject, kAudioHardwarePropertyDevices);
  add(kAudioObjectSystemObject, kAudioHardwarePropertyDefaultOutputDevice);
  permanent_ = listeners_.size();
}

Watch::~Watch() {
  followVolume(kAudioObjectUnknown);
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

void Watch::followVolume(AudioDeviceID device) {
  if (device == volumeOf_) return;
  const auto where = address(VOLUME, kAudioObjectPropertyScopeOutput);
  if (volumeOf_ != kAudioObjectUnknown) AudioObjectRemovePropertyListenerBlock(volumeOf_, &where, queue_, volumeBlock_);
  volumeOf_ = device;
  if (device != kAudioObjectUnknown) AudioObjectAddPropertyListenerBlock(device, &where, queue_, volumeBlock_);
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
