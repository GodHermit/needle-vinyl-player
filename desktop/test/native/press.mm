// Presses a media key the way macOS does, but only inside this process.
#include <napi.h>
#import <MediaPlayer/MediaPlayer.h>

/** Not public, and therefore only here: it runs the handlers that were added to a command. */
@interface MPRemoteCommand (Test)
- (void)invokeCommandWithEvent:(MPRemoteCommandEvent*)event completion:(void (^)(NSArray*))completion;
@end
@interface MPRemoteCommandEvent (Test)
- (instancetype)initWithCommand:(MPRemoteCommand*)command mediaRemoteType:(unsigned)type options:(NSDictionary*)options;
@end

static Napi::Object init(Napi::Env env, Napi::Object exports) {
  exports.Set("press", Napi::Function::New(env, [](const Napi::CallbackInfo& info) {
    const std::string name = info[0].ToString();
    auto* center = MPRemoteCommandCenter.sharedCommandCenter;
    MPRemoteCommand* command = name == "play"    ? center.playCommand
                               : name == "pause" ? center.pauseCommand
                               : name == "stop"  ? center.stopCommand
                                                 : center.togglePlayPauseCommand;
    [command invokeCommandWithEvent:[[MPRemoteCommandEvent alloc] initWithCommand:command mediaRemoteType:0 options:@{}] completion:^(NSArray*) {}];
  }));
  return exports;
}

NODE_API_MODULE(press, init)
