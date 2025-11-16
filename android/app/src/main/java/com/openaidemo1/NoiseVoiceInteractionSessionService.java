package com.openaidemo1;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.service.voice.VoiceInteractionSession;
import android.service.voice.VoiceInteractionSessionService;
import android.util.Log;

public class NoiseVoiceInteractionSessionService extends VoiceInteractionSessionService {
    private static final String TAG = "NoiseVoiceSession";

    @Override
    public VoiceInteractionSession onNewSession(Bundle args) {
        Log.d(TAG, "🎯 New voice interaction session started");
        return new VoiceInteractionSession(this) {
            @Override
            public void onShow(Bundle args, int showFlags) {
                super.onShow(args, showFlags);
                Log.d(TAG, "🎙️ Voice interaction session shown - launching app");
                
                // Launch the main activity when voice button is pressed
                Context context = NoiseVoiceInteractionSessionService.this;
                Intent intent = new Intent(context, MainActivity.class);
                intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                intent.putExtra("VOICE_ASSISTANT_TRIGGERED", true);
                context.startActivity(intent);
                
                // Close this session immediately
                finish();
            }
            
            @Override
            public void onHide() {
                super.onHide();
                Log.d(TAG, "🫥 Voice interaction session hidden");
            }
        };
    }
}