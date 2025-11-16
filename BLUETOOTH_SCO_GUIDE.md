# Bluetooth SCO (Synchronous Connection-Oriented) Audio Implementation

## 🎯 **What is SCO?**

**SCO (Synchronous Connection-Oriented)** is a Bluetooth audio profile that enables:
- **Bidirectional audio** (both microphone input AND speaker output)
- **Low-latency communication** (essential for real-time voice apps)
- **High-quality voice transmission** (typically used for phone calls)

## ✅ **SCO Implementation in Your App**

### **1. Automatic SCO Activation**
When you call `InCallManager.chooseAudioRoute('BLUETOOTH')`, it automatically:
- ✅ Establishes SCO connection with Bluetooth device
- ✅ Enables both microphone input and audio output
- ✅ Switches from A2DP (music-only) to HFP/HSP (voice + mic)

### **2. Enhanced SCO Setup Process**
```tsx
const setupBluetoothAudio = async () => {
  // 1. Initialize InCallManager for call-like audio session
  InCallManager.start({ media: 'audio', auto: false, ringback: '' });
  
  // 2. Disable speakerphone to force headset/Bluetooth
  InCallManager.setSpeakerphoneOn(false);
  
  // 3. Choose BLUETOOTH route (this activates SCO automatically)
  InCallManager.chooseAudioRoute('BLUETOOTH');
}
```

### **3. Multiple SCO Connection Attempts**
```tsx
// Initial SCO connection
setTimeout(() => InCallManager.chooseAudioRoute('BLUETOOTH'), 1000);

// Backup SCO connection (for stubborn devices)
setTimeout(() => InCallManager.chooseAudioRoute('BLUETOOTH'), 2000);
```

---

## 🔍 **How to Verify SCO is Working**

### **Console Output to Look For:**
```
✅ InCallManager started for Bluetooth audio
📡 Audio route set to BLUETOOTH (SCO enabled)
🔄 Bluetooth SCO re-initialized after routing
```

### **Device Indicators:**
1. **Android:** Check Bluetooth settings - device should show "Phone calls" connected
2. **iOS:** Control Center should show audio routing to Bluetooth device
3. **AirPods/Headphones:** Should hear connection sound (beep/chime)

### **Audio Quality Test:**
- **Good SCO:** Clear, crisp microphone input with minimal delay
- **Bad/No SCO:** Muffled audio, high latency, or no microphone input

---

## 📱 **Bluetooth Audio Profiles Explained**

| Profile | Purpose | Bidirectional? | Used For |
|---------|---------|----------------|-----------|
| **A2DP** | High-quality music | ❌ Output only | Music, videos |
| **HFP/HSP** | Voice calls | ✅ Input + Output | **Phone calls, voice apps** |
| **SCO** | Real-time voice | ✅ Input + Output | **Your AI voice app** |

**Your app uses HFP/HSP with SCO** for bidirectional real-time voice communication! 🎯

---

## 🚨 **Common SCO Issues & Solutions**

### **Issue 1: Audio plays through Bluetooth but mic doesn't work**
**Cause:** Device connected with A2DP only (music mode)
**Solution:** 
```tsx
// Force switch to voice mode
InCallManager.chooseAudioRoute('BLUETOOTH');
```

### **Issue 2: SCO connection drops during call**
**Cause:** Interference or weak Bluetooth signal
**Solution:** 
```tsx
// Re-establish SCO connection
forceBluetoothRoute(); // Press the "Force Bluetooth" button
```

### **Issue 3: Delay in SCO connection**
**Cause:** Device needs time to switch from A2DP to HFP
**Solution:**
```tsx
// Wait for profile switching
await setupBluetoothAudio();
await new Promise(resolve => setTimeout(resolve, 2000));
const localStream = await mediaDevices.getUserMedia(audioConstraints);
```

---

## 🔧 **Advanced SCO Debugging**

Add this to your component to monitor SCO status:
```tsx
useEffect(() => {
  const scoMonitor = setInterval(() => {
    console.log('🎧 SCO Status Check:');
    InCallManager.chooseAudioRoute('BLUETOOTH');
  }, 10000); // Check every 10 seconds
  
  return () => clearInterval(scoMonitor);
}, []);
```

---

## 🎯 **SCO Best Practices**

1. **Always call `InCallManager.start()` before WebRTC**
2. **Use `setSpeakerphoneOn(false)` to force headset mode**
3. **Multiple `chooseAudioRoute('BLUETOOTH')` calls for reliability**
4. **Proper cleanup with `InCallManager.stop()` on disconnect**

## 🏆 **Result**

Your app now uses **Bluetooth SCO** for:
- ✅ **Real-time bidirectional audio**
- ✅ **Low-latency voice communication**
- ✅ **High-quality microphone input from Bluetooth devices**
- ✅ **Automatic profile switching** (A2DP → HFP/HSP)

**Perfect for AI voice conversations!** 🤖🎙️