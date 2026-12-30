#import <AVFoundation/AVFoundation.h>
#import "hardware.hpp"
#import "streams.hpp"

/** How much sound waits in macOS. Unlike a device, it does not ask for sound at exact moments. */
static constexpr double LEAD_SECONDS = 0.3;
static constexpr int BLOCK = 480;
static constexpr uint64_t FEED_EVERY = 10 * NSEC_PER_MSEC;

struct SpatialOutput::Player {
  Player(Pipeline& pipeline, bool sides) : pipeline(pipeline), channels(sides ? 8 : 2), first(sides ? 4 : 0) {}

  Pipeline& pipeline;
  /** The sides are two of the channels of a 7.1 film: L R C LFE Ls Rs Rls Rrs. The others stay silent. */
  const int channels, first;
  AVSampleBufferAudioRenderer* renderer = nil;
  AVSampleBufferRenderSynchronizer* clock = nil;
  CMAudioFormatDescriptionRef format = nullptr;
  dispatch_queue_t queue = nil;
  dispatch_source_t timer = nil;
  id observer = nil;
  /** Set when macOS threw the waiting sound away, for example because the device changed. */
  std::shared_ptr<std::atomic<bool>> flushed = std::make_shared<std::atomic<bool>>(false);
  /** Set when the device is gone or the renderer gave up. Then nothing may be heard, on no other device either. */
  std::shared_ptr<std::atomic<bool>> dead = std::make_shared<std::atomic<bool>>(false);
  AudioObjectPropertyListenerBlock gone = nil;
  int64_t written = 0;
  bool started = false;
  std::atomic<double> waiting{0};

  /** Runs on `queue`, and is the only one that calls `pipeline.output`. */
  void feed() {
    if (renderer.status == AVQueuedSampleBufferRenderingStatusFailed) dead->store(true);
    if (dead->load()) return silence();
    double now = started ? CMTimeGetSeconds(clock.currentTime) : 0;
    if (flushed->exchange(false)) {
      [renderer flush];
      pipeline.restart();
      written = int64_t(now * pipeline.rate);
    }
    // Too late: a gap was heard. The jump in `written` lets the pipeline count it.
    if (started && double(written) < now * pipeline.rate) written = int64_t((now + LEAD_SECONDS / 2) * pipeline.rate);
    while (renderer.readyForMoreMediaData && double(written) / pipeline.rate - now < LEAD_SECONDS) enqueue();
    if (!started) {
      started = true;
      [clock setRate:1 time:kCMTimeZero];
    }
    waiting.store(std::max(0., double(written) / pipeline.rate - now), std::memory_order_relaxed);
  }

  void silence() {
    if (renderer.muted) return;
    renderer.muted = YES;
    [clock setRate:0];
    [renderer flush];
  }

  void enqueue() {
    const size_t bytes = size_t(BLOCK * channels) * sizeof(float);
    CMBlockBufferRef block = nullptr;
    if (CMBlockBufferCreateWithMemoryBlock(nullptr, nullptr, bytes, nullptr, nullptr, 0, bytes, kCMBlockBufferAssureMemoryNowFlag, &block) != noErr) return;
    char* data = nullptr;
    CMBlockBufferGetDataPointer(block, 0, nullptr, nullptr, &data);
    float left[BLOCK], right[BLOCK];
    pipeline.output(left, right, BLOCK, double(written));
    auto* samples = reinterpret_cast<float*>(data);
    std::fill_n(samples, BLOCK * channels, 0.f);
    for (int i = 0; i < BLOCK; i++) {
      samples[channels * i + first] = left[i];
      samples[channels * i + first + 1] = right[i];
    }
    CMSampleBufferRef sample = nullptr;
    if (CMAudioSampleBufferCreateReadyWithPacketDescriptions(nullptr, block, format, BLOCK, CMTimeMake(written, int32_t(pipeline.rate)),
                                                             nullptr, &sample) == noErr) {
      [renderer enqueueSampleBuffer:sample];
      CFRelease(sample);
    }
    CFRelease(block);
    written += BLOCK;
  }
};

SpatialOutput::SpatialOutput(AudioDeviceID device, Pipeline& pipeline, bool sides)
    : Output(device), player_(std::make_unique<Player>(pipeline, sides)) {
  if (hardware::taken(device)) throw Failure("output", "another app has the output for itself");
  @autoreleasepool {
    start();
  }
}

void SpatialOutput::start() {
  auto* player = player_.get();
  const UInt32 channels = UInt32(player->channels), frame = channels * sizeof(float);
  const AudioStreamBasicDescription format = {player->pipeline.rate, kAudioFormatLinearPCM, kAudioFormatFlagsNativeFloatPacked, frame, 1, frame, channels, 32, 0};
  AudioChannelLayout layout = {};
  layout.mChannelLayoutTag = channels == 2 ? kAudioChannelLayoutTag_Stereo : kAudioChannelLayoutTag_MPEG_7_1_C;
  if (CMAudioFormatDescriptionCreate(nullptr, &format, sizeof layout, &layout, 0, nullptr, nullptr, &player->format) != noErr)
    throw Failure("output", "macOS does not take this format");
  player->renderer = [AVSampleBufferAudioRenderer new];
  // Without this, the sound menu says "Not Available".
  player->renderer.allowedAudioSpatializationFormats = AVAudioSpatializationFormatMonoStereoAndMultichannel;
  const auto uid = hardware::uid(device);
  // Without a name it would play on the default output.
  if (uid.empty()) throw Failure("output", "the output is gone");
  player->renderer.audioOutputDeviceUniqueID = @(uid.c_str());
  player->clock = [AVSampleBufferRenderSynchronizer new];
  [player->clock addRenderer:player->renderer];
  const auto flushed = player->flushed;
  player->observer = [NSNotificationCenter.defaultCenter addObserverForName:AVSampleBufferAudioRendererWasFlushedAutomaticallyNotification
                                                                     object:player->renderer
                                                                      queue:nil
                                                                 usingBlock:^(NSNotification*) { flushed->store(true); }];
  player->queue = dispatch_queue_create("needle.spatial", dispatch_queue_attr_make_with_autorelease_frequency(
      dispatch_queue_attr_make_with_qos_class(DISPATCH_QUEUE_SERIAL, QOS_CLASS_USER_INTERACTIVE, 0), DISPATCH_AUTORELEASE_FREQUENCY_WORK_ITEM));
  player->timer = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, player->queue);
  dispatch_source_set_timer(player->timer, DISPATCH_TIME_NOW, FEED_EVERY, FEED_EVERY / 10);
  dispatch_source_set_event_handler(player->timer, ^{ player->feed(); });
  // Straight from Core Audio, because macOS might go on through another device until JavaScript has stopped it.
  const auto dead = player->dead;
  AVSampleBufferAudioRenderer* renderer = player->renderer;
  const auto id = device;
  player->gone = ^(UInt32, const AudioObjectPropertyAddress*) {
    if (hardware::alive(id)) return;
    dead->store(true);
    renderer.volume = 0;
  };
  const auto where = hardware::address(kAudioDevicePropertyDeviceIsAlive);
  AudioObjectAddPropertyListenerBlock(device, &where, player->queue, player->gone);
  // It may have gone just before.
  if (!hardware::alive(device)) dead->store(true);
  dispatch_resume(player->timer);
}

SpatialOutput::~SpatialOutput() {
  @autoreleasepool {
    stop();
  }
}

void SpatialOutput::stop() {
  if (player_->timer) {
    dispatch_source_cancel(player_->timer);
    const auto where = hardware::address(kAudioDevicePropertyDeviceIsAlive);
    AudioObjectRemovePropertyListenerBlock(device, &where, player_->queue, player_->gone);
    // One of them may be running right now; after this none ever will again.
    dispatch_sync(player_->queue, ^{
    });
    [NSNotificationCenter.defaultCenter removeObserver:player_->observer];
    [player_->clock setRate:0];
    [player_->renderer flush];
  }
  if (player_->format) CFRelease(player_->format);
  // Let go of here, or it could keep the device busy for the next output.
  player_.reset();
}

double SpatialOutput::waitingSeconds() const { return player_->waiting.load(std::memory_order_relaxed); }
