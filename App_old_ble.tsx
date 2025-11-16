import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  Button,
  StyleSheet,
  PermissionsAndroid,
  Platform,
  Alert,
  ToastAndroid,
  Linking,
} from 'react-native';
import {
  RTCPeerConnection,
  RTCSessionDescription,
  mediaDevices,
} from 'react-native-webrtc';
import InCallManager from 'react-native-incall-manager';

// WebRTC Configuration with additional STUN servers for better connectivity
const RTC_CONFIGURATION = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

const App = () => {
  const [connectStatus, setConnectStatus] = useState('notConnect'); // notConnect, connecting, connected
  const [peerConnection, setPeerConnection] = useState(null);
  const [dataChannel, setDataChannel] = useState(null);
  const [outputText, setOutputText] = useState('');
  const [bluetoothAvailable, setBluetoothAvailable] = useState(false);
  const [audioDevicesList, setAudioDevicesList] = useState([]);
  const localStreamRef = useRef(null);

  // Request all necessary permissions on component mount
  useEffect(() => {
    const setupPermissions = async () => {
      if (Platform.OS === 'android') {
        await requestAllPermissions();
      }
      
      // Check for Bluetooth availability after permissions granted
      await checkBluetoothAudioAvailability();
    };
    
    setupPermissions();
    
    // Cleanup on unmount
    return () => {
      if (connectStatus === 'connected') {
        disconnectWebSocket();
      }
    };
  }, []);

  // Combine all permission requests in one function
  const requestAllPermissions = async () => {
    try {
      // Request audio permission
      const audioGranted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        {
          title: 'Microphone Permission',
          message: 'This app needs access to your microphone to make calls.',
          buttonNeutral: 'Ask Me Later',
          buttonNegative: 'Cancel',
          buttonPositive: 'OK',
        }
      );
      
      // Request Bluetooth permissions based on Android version
      let bluetoothPermissions = true;
      
      // For all Android versions
      if (Platform.Version < 31) {
        // Pre-Android 12 (API < 31) uses these Bluetooth permissions
        const bluetoothGranted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.BLUETOOTH,
          {
            title: 'Bluetooth Permission',
            message: 'This app needs access to Bluetooth for headset support.',
            buttonNeutral: 'Ask Me Later',
            buttonNegative: 'Cancel',
            buttonPositive: 'OK',
          }
        );
        
        const bluetoothAdminGranted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADMIN,
          {
            title: 'Bluetooth Admin Permission',
            message: 'This app needs to manage Bluetooth connections.',
            buttonNeutral: 'Ask Me Later',
            buttonNegative: 'Cancel',
            buttonPositive: 'OK',
          }
        );
        
        // For Android 6-11, Bluetooth scanning requires location
        if (Platform.Version >= 23) {
          const locationGranted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
            {
              title: 'Location Permission',
              message: 'This app needs location access to detect Bluetooth devices.',
              buttonNeutral: 'Ask Me Later',
              buttonNegative: 'Cancel',
              buttonPositive: 'OK',
            }
          );
          
          bluetoothPermissions = 
            bluetoothGranted === PermissionsAndroid.RESULTS.GRANTED &&
            bluetoothAdminGranted === PermissionsAndroid.RESULTS.GRANTED &&
            locationGranted === PermissionsAndroid.RESULTS.GRANTED;
        } else {
          bluetoothPermissions = 
            bluetoothGranted === PermissionsAndroid.RESULTS.GRANTED &&
            bluetoothAdminGranted === PermissionsAndroid.RESULTS.GRANTED;
        }
      } else {
        // For Android 12+ (API 31+), use the new Bluetooth permissions
        try {
          const bluetoothConnectGranted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
            {
              title: 'Bluetooth Connect Permission',
              message: 'This app needs to connect to Bluetooth devices for headset audio.',
              buttonNeutral: 'Ask Me Later',
              buttonNegative: 'Cancel',
              buttonPositive: 'OK',
            }
          );
          
          console.log('BLUETOOTH_CONNECT permission request result:', bluetoothConnectGranted);
          
          // Add delay to avoid permission dialog overlap
          await new Promise(resolve => setTimeout(resolve, 500));
          
          const bluetoothScanGranted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
            {
              title: 'Bluetooth Scan Permission',
              message: 'This app needs to scan for nearby Bluetooth devices.',
              buttonNeutral: 'Ask Me Later',
              buttonNegative: 'Cancel',
              buttonPositive: 'OK',
            }
          );
          
          console.log('BLUETOOTH_SCAN permission request result:', bluetoothScanGranted);
          
          bluetoothPermissions = 
            bluetoothConnectGranted === PermissionsAndroid.RESULTS.GRANTED &&
            bluetoothScanGranted === PermissionsAndroid.RESULTS.GRANTED;
        } catch (error) {
          console.error('Error requesting Android 12+ Bluetooth permissions:', error);
          bluetoothPermissions = false;
        }
      }
      
      // Check MODIFY_AUDIO_SETTINGS permission too, which is crucial for audio routing
      const modifyAudioGranted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.MODIFY_AUDIO_SETTINGS,
        {
          title: 'Audio Settings Permission',
          message: 'This app needs to modify audio settings to use Bluetooth headsets.',
          buttonNeutral: 'Ask Me Later',
          buttonNegative: 'Cancel',
          buttonPositive: 'OK',
        }
      );
      
      const allPermissionsGranted = 
        audioGranted === PermissionsAndroid.RESULTS.GRANTED && 
        bluetoothPermissions &&
        modifyAudioGranted === PermissionsAndroid.RESULTS.GRANTED;
      
      console.log('Permission status - Audio:', audioGranted === PermissionsAndroid.RESULTS.GRANTED);
      console.log('Permission status - Bluetooth:', bluetoothPermissions);
      console.log('Permission status - Modify Audio:', modifyAudioGranted === PermissionsAndroid.RESULTS.GRANTED);
      
      if (!allPermissionsGranted) {
        showMessage('Some permissions were denied. App functionality may be limited.');
      }
      
      return allPermissionsGranted;
    } catch (error) {
      console.error('Error requesting permissions:', error);
      return false;
    }
  };

  // Display message to user (Toast on Android, Alert on iOS)
  const showMessage = (message) => {
    if (Platform.OS === 'android') {
      ToastAndroid.show(message, ToastAndroid.SHORT);
    } else {
      Alert.alert('Notice', message);
    }
  };

  // Improved Bluetooth audio detection
  const checkBluetoothAudioAvailability = async () => {
    try {
      console.log('Checking for audio devices...');
      
      // Use WebRTC's enumerateDevices to check available audio input and output devices
      const devices = await mediaDevices.enumerateDevices();
      const audioInputDevices = devices.filter(device => device.kind === 'audioinput');
      const audioOutputDevices = devices.filter(device => device.kind === 'audiooutput');
      
      // Store all audio devices for debugging
      setAudioDevicesList([...audioInputDevices, ...audioOutputDevices]);
      
      console.log('Available audio input devices:', audioInputDevices);
      console.log('Available audio output devices:', audioOutputDevices);
      
      // Check device labels for Bluetooth indicators
      const possibleBluetoothInput = audioInputDevices.some(device => 
        device.label.toLowerCase().includes('bluetooth') || 
        device.label.toLowerCase().includes('headset') ||
        device.label.toLowerCase().includes('wireless') ||
        device.label.toLowerCase().includes('airpods') ||
        device.label.toLowerCase().includes('headphone')
      );
      
      const possibleBluetoothOutput = audioOutputDevices.some(device => 
        device.label.toLowerCase().includes('bluetooth') || 
        device.label.toLowerCase().includes('headset') ||
        device.label.toLowerCase().includes('wireless') ||
        device.label.toLowerCase().includes('airpods') ||
        device.label.toLowerCase().includes('headphone')
      );
      
      const detectedBluetooth = possibleBluetoothInput || possibleBluetoothOutput;
      
      // Also check if we have multiple audio devices (a potential indicator)
      const multipleDevices = audioInputDevices.length > 1 || audioOutputDevices.length > 1;
      
      setBluetoothAvailable(detectedBluetooth || multipleDevices);
      console.log('Bluetooth device detected:', detectedBluetooth || multipleDevices);
      
      // Try to use InCallManager to check for bluetooth availability as an alternative approach
      try {
        // Start InCallManager briefly just to check audio route status
        InCallManager.start({ media: 'audio' });
        
        // On Android, we can check if a SCO (Bluetooth) audio connection is available
        if (Platform.OS === 'android' && InCallManager.getIsWiredHeadsetPluggedIn) {
          const headsetInfo = await InCallManager.getIsWiredHeadsetPluggedIn();
          console.log('Headset info:', headsetInfo);
          
          // If the headset isn't wired but we detected something, it might be Bluetooth
          if (!headsetInfo.isWiredHeadsetPluggedIn && headsetInfo.isHeadsetPluggedIn) {
            console.log('Bluetooth headset detected through InCallManager');
            setBluetoothAvailable(true);
          }
        }
        
        // Stop InCallManager for now
        InCallManager.stop();
      } catch (error) {
        console.error('Failed to check InCallManager audio route:', error);
      }
      
      return detectedBluetooth || multipleDevices;
    } catch (error) {
      console.error('Failed to check audio devices:', error);
      // Assume bluetooth might be available as a fallback
      setBluetoothAvailable(true);
      return true;
    }
  };

  // Improved audio routing with better Bluetooth handling
  const setupAudioRouting = async () => {
    try {
      // Start InCallManager with audio focus
      InCallManager.start({ 
        media: 'audio', 
        auto: true,
        ringback: '_DTMF_' // Use null or a string to specify a custom ringback sound
      });
      
      // Wait a moment for InCallManager to initialize
      await new Promise(resolve => setTimeout(resolve, 300));
      
      // If we think Bluetooth is available, try to route audio through it
      if (bluetoothAvailable) {
        console.log('Attempting to route audio through Bluetooth device');
        
        // First turn off speaker to prevent audio from going there
        InCallManager.setForceSpeakerphoneOn(false);
        
        // For Android, we explicitly enable Bluetooth SCO
        if (Platform.OS === 'android') {
          // When bluetooth is enabled, InCallManager will route audio to it
          InCallManager.setBluetoothScoOn(true);
          
          // Check if it worked after a short delay
          setTimeout(() => {
            // On some devices, we need to check if SCO actually connected
            if (InCallManager.getIsWiredHeadsetPluggedIn) {
              InCallManager.getIsWiredHeadsetPluggedIn()
                .then(result => {
                  console.log('Headset status after routing attempt:', result);
                  if (!result.isScoOn) {
                    console.log('SCO did not activate, trying again...');
                    // Try one more time
                    InCallManager.setBluetoothScoOn(true);
                  }
                })
                .catch(error => console.error('Error checking SCO status:', error));
            }
          }, 500);
        }
        
        // For iOS, InCallManager will handle routing automatically
        // but we can manually check audio route if needed
      } else {
        console.log('No Bluetooth device detected, using speakerphone');
        InCallManager.setSpeakerphoneOn(true);
      }
    } catch (error) {
      console.error('Failed to setup audio routing:', error);
      // Fallback to speaker
      try {
        InCallManager.setSpeakerphoneOn(true);
      } catch (fallbackError) {
        console.error('Failed to enable speakerphone as fallback:', fallbackError);
      }
    }
  };

  // Update button UI text based on connection status
  const refreshStatusButtonUI = () => {
    if (connectStatus === 'notConnect') {return 'Connect';}
    if (connectStatus === 'connecting') {return 'Connecting...';}
    if (connectStatus === 'connected')  {return 'DisConnect';}
  };

  // Connect to OpenAI WebSocket for real-time communication
  const connectWebSocket = async () => {
    if (connectStatus !== 'notConnect') {
      return;
    }
    setConnectStatus('connecting');

    try {
      // Explicitly check and request all needed permissions first
      console.log('Requesting permissions before connecting...');
      
      if (Platform.OS === 'android') {
        const permissionsGranted = await requestAllPermissions();
        console.log('All permissions granted:', permissionsGranted);
        
        if (!permissionsGranted) {
          console.warn('Required permissions not granted');
          showMessage('Please grant all permissions to use Bluetooth headsets');
          setConnectStatus('notConnect');
          return;
        }
        
        // Additional verification of Bluetooth permissions specifically
        let bluetoothPermissionsMissing = false;
        
        if (Platform.Version >= 31) {
          // For Android 12+
          const bluetoothConnectPermission = await PermissionsAndroid.check(
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT
          );
          
          const bluetoothScanPermission = await PermissionsAndroid.check(
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN
          );
          
          bluetoothPermissionsMissing = !bluetoothConnectPermission || !bluetoothScanPermission;
        } else {
          // For older Android versions
          const bluetoothPermission = await PermissionsAndroid.check(
            PermissionsAndroid.PERMISSIONS.BLUETOOTH
          );
          
          bluetoothPermissionsMissing = !bluetoothPermission;
        }
        
        if (bluetoothPermissionsMissing) {
          console.warn('Bluetooth permissions still missing, offering to open settings');
          
          Alert.alert(
            'Bluetooth Permissions Required',
            'Please enable Bluetooth permissions in system settings to continue.',
            [
              {
                text: 'Cancel',
                onPress: () => {
                  console.log('User canceled permissions');
                  setConnectStatus('notConnect');
                },
                style: 'cancel',
              },
              {
                text: 'Open Settings',
                onPress: () => {
                  // Open app settings
                  try {
                    if (Platform.OS === 'ios') {
                      Linking.openURL('app-settings:'); 
                    } else {
                      Linking.openSettings();
                    }
                  } catch (err) {
                    console.error('Could not open settings:', err);
                  }
                  setConnectStatus('notConnect');
                },
              },
            ]
          );
          return;
        }
      }
      
      // Check for Bluetooth availability again before proceeding
      await checkBluetoothAudioAvailability();

      // 1. Get WebSocket key
      const secretDict = await getOpenAIWebSocketSecretKey();
      console.log('1. Secret Key received');

      // 2. Init RTCPeerConnection
      const pc = new RTCPeerConnection(RTC_CONFIGURATION);
      console.log('2. RTCPeerConnection initialized');

      // 3. Setup local audio with Bluetooth if available
      console.log('3. Setting up local audio');
      
      // Setup audio routing before getting user media
      await setupAudioRouting();
      
      // Use a small delay to let audio routing take effect
      await new Promise(resolve => setTimeout(resolve, 800));
      
      // Get media with audio constraints that favor higher quality audio
      const constraints = {
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          // These constraints help prioritize external microphones on some devices
          optional: [
            { googHighpassFilter: true },
            { googAudioMirroring: false },
          ]
        },
        video: false
      };
      
      const localStream = await mediaDevices.getUserMedia(constraints);

      if (!localStream || localStream.getTracks().length === 0) {
        console.error('No audio tracks found in the local stream');
        showMessage('Failed to access microphone');
        setConnectStatus('notConnect');
        return;
      } else {
        // Log audio track details for debugging
        localStream.getTracks().forEach((track) => {
          console.log('Local audio track:', track.id, track.label, track.enabled);
          
          // Log audio track settings
          if (track.kind === 'audio' && track.getSettings) {
            const settings = track.getSettings();
            console.log('Audio track settings:', settings);
          }
        });
      }

      // Add tracks to peer connection
      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
      localStreamRef.current = localStream;

      // Handle incoming remote audio tracks
      pc.ontrack = (event) => {
        console.log('Remote audio track received:', event.streams[0]);
        // Ensure audio routes correctly when we receive remote audio
        if (event.streams[0]) {
          setupAudioRouting();
        }
      };

      // 4. Create data channel for messaging
      console.log('4. Creating data channel');
      const channel = pc.createDataChannel('oai-events', { ordered: true });
      
      channel.onopen = () => {
        console.log('Data channel is open');
        showMessage('Connection established!');
      };
      
      channel.onmessage = (event) => {
        console.log('Received message:', event.data);
        handleOpenAIEvent(event);
      };

      setPeerConnection(pc);
      setDataChannel(channel);

      // 5. Create SDP Offer for WebRTC negotiation
      console.log('5. Creating SDP Offer');
      let sessionConstraints = {
        mandatory: {
          OfferToReceiveAudio: true,
          OfferToReceiveVideo: false,
          VoiceActivityDetection: true,
        },
      };
      const offer = await pc.createOffer(sessionConstraints);
      console.log('SDP Offer generated');

      // Validate SDP Offer
      if (!offer.sdp || !offer.sdp.includes('m=audio')) {
        console.error('Invalid SDP Offer, missing audio track');
        showMessage('Failed to create valid connection offer');
        setConnectStatus('notConnect');
        return;
      }

      // 6. Set Local Description
      console.log('6. Setting Local Description');
      try {
        const rsd = new RTCSessionDescription(offer);
        await pc.setLocalDescription(rsd);
        console.log('Local description set successfully');
      } catch (error) {
        console.error('Error setting local description:', error);
        showMessage('Connection setup failed');
        setConnectStatus('notConnect');
        return;
      }

      // 7. Send SDP to OpenAI
      console.log('7. Sending SDP to OpenAI');
      const clientSecret = secretDict?.client_secret?.value;
      if (clientSecret) {
        await sendSDPToServer(pc, offer, clientSecret);
        setConnectStatus('connected');
        showMessage('Connected successfully!');
      } else {
        console.error('Client secret is missing');
        showMessage('Authentication failed');
        setConnectStatus('notConnect');
      }
    } catch (error) {
      console.error('Error during WebRTC connection:', error);
      showMessage('Connection failed: ' + error.message);
      setConnectStatus('notConnect');
    }
  };

  // Get OpenAI WebSocket Secret Key
  const getOpenAIWebSocketSecretKey = async () => {
    const url = 'https://api.openai.com/v1/realtime/sessions';
    const OPENAI_API_KEY = process.env.OPENAI_API_KEY || 'YOUR_OPENAI_API_KEY_HERE';

    const body = {
      model: 'gpt-4o-mini-realtime-preview-2024-12-17',
      voice: 'alloy',
    };

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch secret key: ${response.status} ${response.statusText}`);
      }

      return await response.json();
    } catch (error) {
      console.error('API error:', error);
      throw new Error('Failed to authenticate with OpenAI: ' + error.message);
    }
  };

  // Send SDP to OpenAI service
  const sendSDPToServer = async (pc, offer, clientSecret) => {
    console.log('Sending SDP to OpenAI service');
    const url = 'https://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview-2024-12-17';

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${clientSecret}`,
          'Content-Type': 'application/sdp',
        },
        body: offer.sdp,
      });

      if (!response.ok) {
        throw new Error(`Failed to send SDP: ${response.status} ${response.statusText}`);
      }

      const remoteSDP = await response.text();
      console.log('Remote SDP received');

      const remoteDescription = new RTCSessionDescription({ type: 'answer', sdp: remoteSDP });
      await pc.setRemoteDescription(remoteDescription);

      console.log('Remote SDP set successfully');
    } catch (error) {
      console.error('SDP exchange error:', error);
      throw new Error('Failed to establish connection: ' + error.message);
    }
  };

  // Disconnect from WebRTC connection
  const disconnectWebSocket = () => {
    console.log('Disconnecting WebRTC connection');
    
    // Close peer connection
    if (peerConnection) {
      peerConnection.close();
      setPeerConnection(null);
    }
    
    // Close data channel
    if (dataChannel) {
      dataChannel.close();
      setDataChannel(null);
    }
    
    // Stop local audio tracks
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        track.stop();
        console.log('Stopped audio track:', track.id);
      });
      localStreamRef.current = null;
    }
    
    // Stop InCallManager
    try {
      InCallManager.stop();
      console.log('InCallManager stopped');
    } catch (error) {
      console.error('Error stopping InCallManager:', error);
    }
    
    setConnectStatus('notConnect');
    showMessage('Disconnected');
  };

  // Handle OpenAI WebSocket events
  const handleOpenAIEvent = (event) => {
    try {
      const message = JSON.parse(event.data);
      const { type } = message;
      
      switch (type) {
        case 'input_audio_buffer.speech_started':
          console.log('Speech started');
          break;
        case 'input_audio_buffer.speech_stopped':
          console.log('Speech stopped');
          break;
        case 'input_audio_buffer.committed':
          console.log('Audio buffer committed');
          break;
        case 'response.audio_transcript.done':
          console.log('Transcript received:', message.transcript);
          setOutputText(message.transcript);
          break;
        default:
          console.log('Unknown event type:', type);
      }
    } catch (error) {
      console.error('Error parsing WebSocket message:', error);
    }
  };

  // Format device list for display
  const formatDeviceList = () => {
    if (audioDevicesList.length === 0) return "None detected";
    
    return audioDevicesList.map((device, index) => 
      `${index + 1}. ${device.label} (${device.kind})`
    ).join('\n');
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>WebRTC with Bluetooth Support</Text>
      
      <Text style={[styles.statusText, bluetoothAvailable ? styles.statusAvailable : styles.statusUnavailable]}>
        Bluetooth Audio: {bluetoothAvailable ? 'Available' : 'Not Available'}
      </Text>
      
      <Button
        title={refreshStatusButtonUI()}
        onPress={() => {
          if (connectStatus === 'notConnect') {
            connectWebSocket();
          } else if (connectStatus === 'connected') {
            disconnectWebSocket();
          }
        }}
      />
      
      <View style={styles.buttonContainer}>
        <Button
          title="Check Audio Devices"
          onPress={checkBluetoothAudioAvailability}
        />
        
        {Platform.OS === 'android' && (
          <Button
            title="Request Permissions"
            onPress={requestAllPermissions}
          />
        )}
      </View>
      
      <Text style={styles.leftTitle}>Detected Audio Devices:</Text>
      <Text style={styles.deviceList}>
        {formatDeviceList()}
      </Text>
      
      <Text style={styles.leftTitle}>Output Text:</Text>
      <Text style={styles.outputText}>{outputText}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#f5f5f5',
  },
  title: {
    width: '100%',
    textAlign: 'center',
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 16,
    color: '#333',
  },
  statusText: {
    fontSize: 16,
    marginBottom: 24,
    fontWeight: 'bold',
  },
  statusAvailable: {
    color: '#2a9d8f',
  },
  statusUnavailable: {
    color: '#e63946',
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 20,
    marginBottom: 20,
  },
  leftTitle: {
    width: '100%',
    textAlign: 'left',
    fontSize: 16,
    fontWeight: 'bold',
    marginTop: 20,
    color: '#333',
  },
  deviceList: {
    width: '100%',
    padding: 10,
    backgroundColor: '#e0e0e0',
    borderRadius: 5,
    marginTop: 5,
    fontSize: 14,
    color: '#333',
  },
  outputText: {
    marginTop: 10,
    width: '100%',
    minHeight: 150,
    padding: 12,
    textAlign: 'left',
    fontSize: 14,
    color: 'white',
    backgroundColor: '#333',
    borderRadius: 6,
  },
});

export default App;