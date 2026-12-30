// What JavaScript sees of the audio engine; the types are in desktop/engine/addon.ts.
#include <napi.h>
#import <MediaPlayer/MediaPlayer.h>
#include <memory>
#include <optional>
#include "core/pipeline.hpp"
#import "mac/hardware.hpp"
#import "mac/streams.hpp"

using Napi::CallbackInfo;
using Napi::Function;
using Napi::Object;
using Js = Napi::Value;

static Napi::Error error(Napi::Env env, const Failure& failure) {
  auto result = Napi::Error::New(env, failure.what());
  result.Set("kind", failure.kind);
  return result;
}

static ToneSettings toneOf(const Js& value) {
  const auto object = value.As<Object>();
  const auto bands = object.Get("bands").As<Napi::Array>();
  ToneSettings tone;
  for (uint32_t i = 0; i < tone.bands.size(); i++) tone.bands[i] = bands.Get(i).ToNumber().DoubleValue();
  tone.untouched = object.Get("untouched").ToNumber().DoubleValue();
  tone.filtered = object.Get("filtered").ToNumber().DoubleValue();
  return tone;
}

static Object objectOf(Napi::Env env, const Stats& stats) {
  auto o = Object::New(env);
  o["left"] = stats.left;
  o["right"] = stats.right;
  auto buffer = Object::New(env);
  buffer["buffering"] = Napi::Boolean::New(env, stats.buffering);
  buffer["fillMs"] = stats.fillMs;
  buffer["lowestMs"] = stats.lowestMs;
  buffer["highestMs"] = stats.highestMs;
  buffer["underruns"] = stats.underruns;
  buffer["overflows"] = stats.overflows;
  buffer["recentres"] = stats.recentres;
  o["buffer"] = buffer;
  o["lost"] = stats.lost;
  o["dropouts"] = stats.dropouts;
  o["inputs"] = stats.inputs;
  o["outputs"] = stats.outputs;
  return o;
}

static Object spectrumOf(Napi::Env env, Pipeline& pipeline, double delaySeconds) {
  constexpr size_t BINS = SpectrumTap::SIZE / 2;
  auto left = Napi::Float32Array::New(env, BINS), right = Napi::Float32Array::New(env, BINS);
  pipeline.spectrum.read(std::llround(delaySeconds * pipeline.rate), left.Data(), right.Data());
  auto o = Object::New(env);
  o["left"] = left;
  o["right"] = right;
  o["hertz"] = pipeline.rate / SpectrumTap::SIZE;
  return o;
}

/** The pipeline without devices, for the tests and for a simulated turntable. */
class TestPipeline : public Napi::ObjectWrap<TestPipeline> {
 public:
  static Function define(Napi::Env env) {
    return DefineClass(env, "Pipeline",
                       {InstanceMethod<&TestPipeline::input>("input"), InstanceMethod<&TestPipeline::output>("output"),
                        InstanceMethod<&TestPipeline::setVolume>("setVolume"), InstanceMethod<&TestPipeline::setTone>("setTone"),
                        InstanceMethod<&TestPipeline::setBuffer>("setBuffer"), InstanceMethod<&TestPipeline::restart>("restart"),
                        InstanceMethod<&TestPipeline::stats>("stats"),
                        InstanceMethod<&TestPipeline::spectrum>("spectrum")});
  }
  explicit TestPipeline(const CallbackInfo& info)
      : ObjectWrap(info), pipeline_(info[0].ToNumber().DoubleValue(), info[1].ToNumber().DoubleValue(), toneOf(info[2])) {}

 private:
  /** (left followed by right, sample time) */
  Js input(const CallbackInfo& info) {
    auto planar = info[0].As<Napi::Float32Array>();
    const size_t frames = planar.ElementLength() / 2;
    pipeline_.input(planar.Data(), planar.Data() + frames, int64_t(frames), info[1].ToNumber().DoubleValue());
    return info.Env().Undefined();
  }
  /** Fills the array with left followed by right. */
  Js output(const CallbackInfo& info) {
    auto planar = info[0].As<Napi::Float32Array>();
    const size_t frames = planar.ElementLength() / 2;
    pipeline_.output(planar.Data(), planar.Data() + frames, int64_t(frames), info[1].ToNumber().DoubleValue());
    return planar;
  }
  Js setVolume(const CallbackInfo& info) { return pipeline_.setVolume(info[0].ToNumber().DoubleValue()), info.Env().Undefined(); }
  Js setTone(const CallbackInfo& info) { return pipeline_.setTone(toneOf(info[0])), info.Env().Undefined(); }
  Js setBuffer(const CallbackInfo& info) { return pipeline_.setBuffer(info[0].ToNumber().DoubleValue()), info.Env().Undefined(); }
  Js restart(const CallbackInfo& info) { return pipeline_.restart(), info.Env().Undefined(); }
  Js stats(const CallbackInfo& info) { return objectOf(info.Env(), pipeline_.stats()); }
  Js spectrum(const CallbackInfo& info) { return spectrumOf(info.Env(), pipeline_, info[0].ToNumber().DoubleValue()); }

  Pipeline pipeline_;
};

/** The ring buffer alone, with the interface of src/lib/audio/ring-buffer.ts, to pass the same tests. */
class TestRingBuffer : public Napi::ObjectWrap<TestRingBuffer> {
 public:
  static Function define(Napi::Env env) {
    return DefineClass(
        env, "RingBuffer",
        {InstanceMethod<&TestRingBuffer::write>("write"), InstanceMethod<&TestRingBuffer::read>("read"),
         InstanceMethod<&TestRingBuffer::hold>("hold"), InstanceMethod<&TestRingBuffer::release>("release"),
         InstanceMethod<&TestRingBuffer::setTarget>("setTarget"), InstanceMethod<&TestRingBuffer::resetExtremes>("resetExtremes"),
         field<&RingBuffer::capacity>("capacity"), field<&RingBuffer::target>("target"),
         field<&RingBuffer::underruns>("underruns"), field<&RingBuffer::overflows>("overflows"),
         field<&RingBuffer::recentres>("recentres"), field<&RingBuffer::lowestFill>("lowestFill"),
         field<&RingBuffer::highestFill>("highestFill"), InstanceAccessor<&TestRingBuffer::fill>("fill"),
         InstanceAccessor<&TestRingBuffer::buffering>("buffering")});
  }
  explicit TestRingBuffer(const CallbackInfo& info)
      : ObjectWrap(info), ring_(info[0].ToNumber().DoubleValue(), info[1].ToNumber().DoubleValue()) {}

 private:
  template <auto Member>
  Js get(const CallbackInfo& info) { return Napi::Number::New(info.Env(), double(ring_.*Member)); }
  template <auto Member>
  static PropertyDescriptor field(const char* name) { return InstanceAccessor<&TestRingBuffer::get<Member>>(name); }

  Js write(const CallbackInfo& info) {
    auto planar = info[0].As<Napi::Float32Array>();
    const size_t frames = planar.ElementLength() / 2;
    ring_.write(planar.Data(), planar.Data() + frames, int64_t(frames));
    return info.Env().Undefined();
  }
  Js read(const CallbackInfo& info) {
    auto left = info[0].As<Napi::Float32Array>(), right = info[1].As<Napi::Float32Array>();
    ring_.read(left.Data(), right.Data(), int64_t(left.ElementLength()));
    return info.Env().Undefined();
  }
  Js hold(const CallbackInfo& info) { return ring_.hold(), info.Env().Undefined(); }
  Js release(const CallbackInfo& info) { return ring_.release(), info.Env().Undefined(); }
  Js setTarget(const CallbackInfo& info) { return ring_.setTarget(info[0].ToNumber().DoubleValue()), info.Env().Undefined(); }
  Js resetExtremes(const CallbackInfo& info) { return ring_.resetExtremes(), info.Env().Undefined(); }
  Js fill(const CallbackInfo& info) { return Napi::Number::New(info.Env(), double(ring_.fill())); }
  Js buffering(const CallbackInfo& info) { return Napi::Boolean::New(info.Env(), ring_.buffering()); }

  RingBuffer ring_;
};

/** What plays now. Destroyed from the bottom up: first the streams, then what they use. */
struct Playing {
  std::unique_ptr<Pipeline> pipeline;
  std::unique_ptr<InputStream> input;
  std::unique_ptr<Output> output;
};
static std::optional<Playing> playing;
static std::unique_ptr<hardware::Watch> watch;

static void follow() {
  if (!watch) return;
  watch->follow(playing ? playing->input->device : kAudioObjectUnknown,
                playing && playing->output ? playing->output->device : kAudioObjectUnknown);
}

static AudioDeviceID outputOf(const Js& uid) {
  const auto device = hardware::find(uid.ToString());
  if (device == kAudioObjectUnknown) throw Failure("output", "the output is not connected");
  return device;
}

static Js devices(const CallbackInfo& info) {
  auto env = info.Env();
  auto result = Napi::Array::New(env);
  for (const auto& device : hardware::devices()) {
    auto o = Object::New(env);
    o["uid"] = device.uid;
    o["name"] = device.name;
    o["transport"] = device.transport;
    o["input"] = Napi::Boolean::New(env, device.input);
    o["output"] = Napi::Boolean::New(env, device.output);
    result[result.Length()] = o;
  }
  return result;
}

static Js defaultOutput(const CallbackInfo& info) {
  return Napi::String::New(info.Env(), hardware::uid(hardware::defaultOutput()));
}

/** (devices changed, volume changed) */
static Js onChange(const CallbackInfo& info) {
  const auto caller = [&](const Js& listener) {
    auto call = Napi::ThreadSafeFunction::New(info.Env(), listener.As<Function>(), "needle devices", 0, 1);
    // Listening alone does not keep the process running.
    call.Unref(info.Env());
    return [call] { call.NonBlockingCall(); };
  };
  watch = std::make_unique<hardware::Watch>(caller(info[0]), caller(info[1]));
  // Cleaned up in the opposite order, so before the function it calls.
  info.Env().AddCleanupHook([] { watch.reset(); });
  return info.Env().Undefined();
}

/** ({ input, bufferSeconds, tone }) → { rate, channels }. Then `setOutput` lets it be heard. */
static Js open(const CallbackInfo& info) {
  const auto options = info[0].As<Object>();
  playing.reset();
  try {
    const auto device = hardware::find(options.Get("input").ToString());
    if (device == kAudioObjectUnknown) throw Failure("input-missing", "the input is not connected");
    Playing next;
    next.input = std::make_unique<InputStream>(device);
    next.pipeline = std::make_unique<Pipeline>(next.input->rate, options.Get("bufferSeconds").ToNumber().DoubleValue(), toneOf(options.Get("tone")));
    next.input->start(*next.pipeline);
    playing = std::move(next);
  } catch (const Failure& failure) {
    throw error(info.Env(), failure);
  }
  follow();
  auto o = Object::New(info.Env());
  o["rate"] = playing->pipeline->rate;
  o["channels"] = playing->input->channels;
  return o;
}

static Js close(const CallbackInfo& info) {
  if (watch) watch->follow(kAudioObjectUnknown, kAudioObjectUnknown);
  playing.reset();
  return info.Env().Undefined();
}

static Js closeOutput(const CallbackInfo& info) {
  if (playing) playing->output.reset();
  follow();
  return info.Env().Undefined();
}

/** (uid, spatial, sides): goes to another output. */
static Js setOutput(const CallbackInfo& info) {
  if (!playing) return info.Env().Undefined();
  try {
    playing->output.reset();
    playing->pipeline->restart();
    const auto device = outputOf(info[0]);
    if (info[1].ToBoolean()) playing->output = std::make_unique<SpatialOutput>(device, *playing->pipeline, info[2].ToBoolean());
    else playing->output = std::make_unique<DirectOutput>(device, *playing->pipeline);
  } catch (const Failure& failure) {
    follow();
    throw error(info.Env(), failure);
  }
  follow();
  return info.Env().Undefined();
}

static Js setVolume(const CallbackInfo& info) {
  if (playing) playing->pipeline->setVolume(info[0].ToNumber().DoubleValue());
  return info.Env().Undefined();
}
static Js setTone(const CallbackInfo& info) {
  if (playing) playing->pipeline->setTone(toneOf(info[0]));
  return info.Env().Undefined();
}
static Js setBuffer(const CallbackInfo& info) {
  if (playing) playing->pipeline->setBuffer(info[0].ToNumber().DoubleValue());
  return info.Env().Undefined();
}
static Js stats(const CallbackInfo& info) {
  return playing ? Js(objectOf(info.Env(), playing->pipeline->stats())) : info.Env().Null();
}
static double latencySeconds() {
  return playing->output ? hardware::outputLatencySeconds(playing->output->device) + playing->output->waitingSeconds() : 0;
}

static Js spectrum(const CallbackInfo& info) {
  if (!playing || !playing->output) return info.Env().Null();
  return spectrumOf(info.Env(), *playing->pipeline, latencySeconds());
}

/** How the two devices are doing. */
static Js health(const CallbackInfo& info) {
  auto env = info.Env();
  if (!playing) return env.Null();
  auto o = Object::New(env);
  const auto output = playing->output ? playing->output->device : kAudioObjectUnknown;
  o["inputAlive"] = Napi::Boolean::New(env, hardware::alive(playing->input->device));
  o["inputRate"] = hardware::sampleRate(playing->input->device);
  o["output"] = hardware::uid(output);
  o["outputRate"] = hardware::sampleRate(output);
  o["outputLatencySeconds"] = latencySeconds();
  o["outputMono"] = Napi::Boolean::New(env, playing->output && playing->output->mono());
  return o;
}

// What can be set on an output itself. All take its uid first.

static Js claim(const CallbackInfo& info) {
  return Napi::Boolean::New(info.Env(), hardware::claim(hardware::find(info[0].ToString()), info[1].ToBoolean()));
}
static Js sampleRate(const CallbackInfo& info) {
  return Napi::Number::New(info.Env(), hardware::sampleRate(hardware::find(info[0].ToString())));
}
static Js canRunAt(const CallbackInfo& info) {
  return Napi::Boolean::New(info.Env(), hardware::canRunAt(hardware::find(info[0].ToString()), info[1].ToNumber().DoubleValue()));
}
static Js setSampleRate(const CallbackInfo& info) {
  return hardware::setSampleRate(hardware::find(info[0].ToString()), info[1].ToNumber().DoubleValue()), info.Env().Undefined();
}
static Js setDefaultOutput(const CallbackInfo& info) {
  const auto device = hardware::find(info[0].ToString());
  if (device != kAudioObjectUnknown) hardware::setDefaultOutput(device);
  return info.Env().Undefined();
}
/** Also tells about its changes from now on. */
static Js deviceVolume(const CallbackInfo& info) {
  const auto device = hardware::find(info[0].ToString());
  if (watch) watch->followVolume(device);
  const double volume = hardware::volume(device);
  return volume < 0 ? info.Env().Null() : Js(Napi::Number::New(info.Env(), volume));
}
static Js setDeviceVolume(const CallbackInfo& info) {
  return hardware::setVolume(hardware::find(info[0].ToString()), info[1].ToNumber().DoubleValue()), info.Env().Undefined();
}
static Js volumeChangedBy(const CallbackInfo& info) {
  return Napi::Number::New(info.Env(), hardware::volumeChangedBy(hardware::find(info[0].ToString()), info[1].ToNumber().DoubleValue()));
}

static Js decibelsBetween(const CallbackInfo& info) {
  return Napi::Number::New(info.Env(), hardware::decibelsBetween(hardware::find(info[0].ToString()), info[1].ToNumber().DoubleValue(),
                                                                 info[2].ToNumber().DoubleValue()));
}

/** Empty again when the app quits, because a key may still be pressed after that. Main thread only. */
static std::optional<Napi::ThreadSafeFunction> mediaKeyPressed;

/** Play/pause keys, buttons on headphones and "Now playing". Works only in the main process. */
static Js onMediaKey(const CallbackInfo& info) {
  mediaKeyPressed = Napi::ThreadSafeFunction::New(info.Env(), info[0].As<Function>(), "needle media keys", 0, 1);
  mediaKeyPressed->Unref(info.Env());
  info.Env().AddCleanupHook([] { mediaKeyPressed.reset(); });
  auto* center = MPRemoteCommandCenter.sharedCommandCenter;
  // The blocks live on after this function, so they may refer to nothing in it.
  const auto connect = [](MPRemoteCommand* command, const char* name) {
    [command addTargetWithHandler:^(MPRemoteCommandEvent*) {
      if (!mediaKeyPressed) return MPRemoteCommandHandlerStatusCommandFailed;
      mediaKeyPressed->NonBlockingCall([name](Napi::Env env, Function function) { function.Call({Napi::String::New(env, name)}); });
      return MPRemoteCommandHandlerStatusSuccess;
    }];
  };
  connect(center.playCommand, "play");
  connect(center.pauseCommand, "stop");
  connect(center.stopCommand, "stop");
  connect(center.togglePlayPauseCommand, "toggle");
  return info.Env().Undefined();
}

/** Stopped counts as paused: that keeps the keys here, so that the same key can start the music again. */
static Js setNowPlaying(const CallbackInfo& info) {
  const bool on = info[0].ToBoolean();
  auto* center = MPNowPlayingInfoCenter.defaultCenter;
  center.nowPlayingInfo = @{
    MPMediaItemPropertyTitle : @"Your record",
    MPMediaItemPropertyArtist : @"Needle",
    MPNowPlayingInfoPropertyIsLiveStream : @YES,
    MPNowPlayingInfoPropertyPlaybackRate : on ? @1 : @0,
  };
  center.playbackState = on ? MPNowPlayingPlaybackStatePlaying : MPNowPlayingPlaybackStatePaused;
  return info.Env().Undefined();
}

static Object init(Napi::Env env, Object exports) {
  exports.Set("Pipeline", TestPipeline::define(env));
  exports.Set("RingBuffer", TestRingBuffer::define(env));
  const std::pair<const char*, Js (*)(const CallbackInfo&)> functions[] = {
      {"devices", devices},     {"defaultOutput", defaultOutput}, {"onChange", onChange},     {"open", open},
      {"close", close},         {"setOutput", setOutput},         {"setVolume", setVolume},   {"setTone", setTone},
      {"setBuffer", setBuffer}, {"stats", stats},                 {"spectrum", spectrum},     {"health", health},
      {"closeOutput", closeOutput}, {"claim", claim}, {"sampleRate", sampleRate}, {"canRunAt", canRunAt},
      {"setSampleRate", setSampleRate}, {"setDefaultOutput", setDefaultOutput}, {"deviceVolume", deviceVolume},
      {"setDeviceVolume", setDeviceVolume}, {"volumeChangedBy", volumeChangedBy}, {"decibelsBetween", decibelsBetween},
      {"onMediaKey", onMediaKey}, {"setNowPlaying", setNowPlaying}};
  for (const auto& [name, function] : functions) exports.Set(name, Function::New(env, function, name));
  // Core Audio must not call into a process that is being taken down.
  env.AddCleanupHook([] { playing.reset(); });
  return exports;
}

NODE_API_MODULE(needle, init)
