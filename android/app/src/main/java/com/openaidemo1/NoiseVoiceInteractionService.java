package com.openaidemo1;

import android.service.voice.VoiceInteractionService;
import android.util.Log;

public class NoiseVoiceInteractionService extends VoiceInteractionService {
    private static final String TAG = "NoiseVoiceService";
    
    @Override
    public void onReady() {
        super.onReady();
        Log.d(TAG, "🎙️ Noise Smart Assistant Voice Service ready");
    }
    
    @Override
    public void onShutdown() {
        Log.d(TAG, "🛑 Noise Smart Assistant Voice Service shutdown");
        super.onShutdown();
    }
}