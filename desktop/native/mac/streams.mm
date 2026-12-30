#import "streams.hpp"
#import "hardware.hpp"

/** More than any device asks for at a time. */
static constexpr UInt32 MAX_FRAMES = 16384;
static constexpr AudioUnitElement OUTPUT = 0, INPUT = 1;

static AudioStreamBasicDescription stereo(double rate, UInt32 channels = 2) {
  AudioStreamBasicDescription format = {};
  format.mSampleRate = rate;
  format.mFormatID = kAudioFormatLinearPCM;
  format.mFormatFlags = AudioFormatFlags(kAudioFormatFlagsNativeFloatPacked) | AudioFormatFlags(kAudioFormatFlagIsNonInterleaved);
  format.mBytesPerPacket = format.mBytesPerFrame = sizeof(float);
  format.mFramesPerPacket = 1;
  format.mChannelsPerFrame = channels;
  format.mBitsPerChannel = 32;
  return format;
}

Stream::Stream(const char* failure, AudioDeviceID device) : device(device), failure_(failure) {
  const AudioComponentDescription wanted = {kAudioUnitType_Output, kAudioUnitSubType_HALOutput, kAudioUnitManufacturer_Apple, 0, 0};
  check(AudioComponentInstanceNew(AudioComponentFindNext(nullptr, &wanted), &unit_), "create audio unit");
}

Stream::~Stream() {
  stop();
  if (unit_) AudioComponentInstanceDispose(unit_);
}

void Stream::check(OSStatus status, const char* what) const {
  if (status != noErr) throw Failure(failure_, std::string(what) + ": error " + std::to_string(status));
}

void Stream::start() {
  set(kAudioUnitProperty_MaximumFramesPerSlice, kAudioUnitScope_Global, 0, MAX_FRAMES, "set block size");
  check(AudioUnitInitialize(unit_), "initialize");
  check(AudioOutputUnitStart(unit_), "start");
}

void Stream::stop() {
  if (!unit_) return;
  AudioOutputUnitStop(unit_);
  AudioUnitUninitialize(unit_);
}

InputStream::InputStream(AudioDeviceID device) : Stream("input-busy", device) {
  if (hardware::taken(device)) throw Failure("input-busy", "another app has the input for itself");
  set(kAudioOutputUnitProperty_EnableIO, kAudioUnitScope_Input, INPUT, UInt32(1), "enable input");
  set(kAudioOutputUnitProperty_EnableIO, kAudioUnitScope_Output, OUTPUT, UInt32(0), "disable output");
  set(kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0, device, "choose input");
  AudioStreamBasicDescription hardware = {};
  UInt32 size = sizeof hardware;
  check(AudioUnitGetProperty(unit_, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, INPUT, &hardware, &size), "read format");
  rate = hardware.mSampleRate;
  channels = hardware.mChannelsPerFrame;
  if (rate <= 0 || channels == 0) throw Failure("input-missing", "the input has no format");
  const UInt32 used = std::min<UInt32>(channels, 2);
  set(kAudioUnitProperty_StreamFormat, kAudioUnitScope_Output, INPUT, stereo(rate, used), "set input format");

  buffers_.reset(static_cast<AudioBufferList*>(calloc(1, sizeof(AudioBufferList) + sizeof(AudioBuffer))));
  buffers_->mNumberBuffers = used;
  for (UInt32 c = 0; c < used; c++) samples_[c].resize(MAX_FRAMES);
}

InputStream::~InputStream() { stop(); }

void InputStream::start(Pipeline& pipeline) {
  pipeline_ = &pipeline;
  set(kAudioOutputUnitProperty_SetInputCallback, kAudioUnitScope_Global, 0, AURenderCallbackStruct{callback, this}, "connect input");
  Stream::start();
}

OSStatus InputStream::callback(void* self, AudioUnitRenderActionFlags* flags, const AudioTimeStamp* time, UInt32 bus,
                               UInt32 frames, AudioBufferList*) {
  auto& stream = *static_cast<InputStream*>(self);
  if (frames > MAX_FRAMES) return kAudioUnitErr_TooManyFramesToProcess;
  auto& list = *stream.buffers_;
  for (UInt32 c = 0; c < list.mNumberBuffers; c++)
    list.mBuffers[c] = {1, UInt32(frames * sizeof(float)), stream.samples_[c].data()};
  const OSStatus status = AudioUnitRender(stream.unit_, flags, time, bus, frames, &list);
  if (status != noErr) return status;
  // A mono input plays on both sides.
  stream.pipeline_->input(static_cast<float*>(list.mBuffers[0].mData),
                          static_cast<float*>(list.mBuffers[list.mNumberBuffers - 1].mData), frames, time->mSampleTime);
  return noErr;
}

DirectOutput::DirectOutput(AudioDeviceID device, Pipeline& pipeline)
    : Output(device), Stream("output", device), pipeline_(pipeline) {
  if (hardware::taken(device)) throw Failure("output", "another app has the output for itself");
  set(kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0, device, "choose output");
  AudioStreamBasicDescription hardware = {};
  UInt32 size = sizeof hardware;
  check(AudioUnitGetProperty(unit_, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Output, OUTPUT, &hardware, &size), "read format");
  mono_ = hardware.mChannelsPerFrame == 1;
  set(kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, OUTPUT, stereo(pipeline.rate), "set output format");
  set(kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, OUTPUT, AURenderCallbackStruct{callback, this}, "connect output");
  // Used only when the sample rates differ. Not every version of macOS lets an app choose.
  const UInt32 best = kRenderQuality_Max;
  AudioUnitSetProperty(unit_, kAudioUnitProperty_RenderQuality, kAudioUnitScope_Global, 0, &best, sizeof best);
  start();
}

DirectOutput::~DirectOutput() { stop(); }

OSStatus DirectOutput::callback(void* self, AudioUnitRenderActionFlags*, const AudioTimeStamp* time, UInt32, UInt32 frames,
                                AudioBufferList* list) {
  auto& stream = *static_cast<DirectOutput*>(self);
  auto* left = static_cast<float*>(list->mBuffers[0].mData);
  auto* right = static_cast<float*>(list->mBuffers[1].mData);
  stream.pipeline_.output(left, right, frames, time->mSampleTime);
  if (stream.mono_)
    for (UInt32 i = 0; i < frames; i++) left[i] = right[i] = (left[i] + right[i]) / 2;
  return noErr;
}
