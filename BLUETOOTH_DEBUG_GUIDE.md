# Bluetooth Audio Debug Guide

## Problem: Microphone input sometimes comes from phone instead of Bluetooth earphones

### Root Causes:
1. **Audio routing priority**: Android/iOS prioritize built-in microphone over Bluetooth
2. **Timing issues**: WebRTC starts before Bluetooth audio is properly configured
3. **InCallManager configuration**: Needs proper setup for Bluetooth audio routing

### Solutions Implemented:

## ✅ **1. Enhanced InCallManager Setup**
```tsx
const setupBluetoothAudio = async () => {
  // Initialize with proper audio configuration
  InCallManager.start({ 
    media: 'audio', 
    auto: false, 
    ringback: '' 
  });
  
  // Disable speakerphone (forces headset/Bluetooth)
  InCallManager.setSpeakerphoneOn(false);
  
  // Explicitly choose Bluetooth route
  InCallManager.chooseAudioRoute('BLUETOOTH');
}
```

## ✅ **2. Improved getUserMedia Constraints**
```tsx
const audioConstraints = {
  audio: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: 1,
    sampleRate: 16000,
    sampleSize: 16
  }
};
```

## ✅ **3. Multiple Bluetooth Routing Attempts**
- Initial setup before getting user media
- Secondary attempt when receiving remote audio
- Manual force button for troubleshooting
- Multiple retry attempts for stubborn devices

## ✅ **4. Proper Cleanup**
```tsx
const disconnectWebSocket = () => {
  InCallManager.stop(); // Proper cleanup
  // ... rest of cleanup
}
```

---

## 🔧 **Debugging Steps:**

### **Step 1: Check Console Logs**
Look for these messages in the console:
```
✅ "InCallManager started for Bluetooth audio"
✅ "Audio route set to BLUETOOTH" 
✅ "local track settings: {...}"
```

### **Step 2: Test Manual Bluetooth Force**
- Connect to AI
- Press the "Force Bluetooth" button
- Check console for "🎧 Forcing Bluetooth audio route..."

### **Step 3: Check Audio Track Settings**
```tsx
localStream.getTracks().forEach((track) => {
  console.log('track settings:', track.getSettings());
});
```

### **Step 4: Android Specific**
- Ensure Bluetooth device is connected and set as "Phone audio"
- Check Android Settings > Bluetooth > [Device] > Phone calls enabled
- Test with phone calls first to verify Bluetooth microphone works

### **Step 5: iOS Specific**
- Check Control Center audio routing
- Ensure Bluetooth device shows microphone icon
- Test with Voice Memos app first

---

## 🚨 **Common Issues:**

### **Issue 1: Audio routes to phone speaker**
**Solution:** Call `forceBluetoothRoute()` after connection

### **Issue 2: Bluetooth connects but mic doesn't work**
**Solution:** Check device supports both A2DP (audio) and HFP (microphone)

### **Issue 3: Works sometimes, not others**
**Solution:** Add delay before getting user media:
```tsx
await setupBluetoothAudio();
await new Promise(resolve => setTimeout(resolve, 2000)); // Wait 2s
const localStream = await mediaDevices.getUserMedia(audioConstraints);
```

### **Issue 4: AirPods/Bluetooth headphones detected but no input**
**Solution:** Some Bluetooth devices need explicit permission in system settings

---

## 📱 **Device-Specific Notes:**

### **AirPods:**
- Usually work well with automatic routing
- May need manual force on first connection

### **Other Bluetooth Headphones:**
- Vary by manufacturer
- Some need HFP profile explicitly enabled
- Gaming headsets often problematic

### **Android Wear/Smartwatches:**
- Often interfere with audio routing
- Disable "Phone audio" on watch if issues persist

---

## 🔍 **Advanced Debugging:**

Add this to your component for detailed debugging:
```tsx
useEffect(() => {
  const interval = setInterval(() => {
    console.log('=== AUDIO DEBUG ===');
    checkAudioRouting();
  }, 5000);
  
  return () => clearInterval(interval);
}, []);
```

This will log audio routing status every 5 seconds.
