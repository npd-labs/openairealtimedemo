import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  PermissionsAndroid,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import {
  RTCPeerConnection,
  RTCSessionDescription,
  mediaDevices,
} from 'react-native-webrtc';
import InCallManager from 'react-native-incall-manager';

// FontAwesome icons (you'll need to install: npm install react-native-vector-icons)
import Icon from 'react-native-vector-icons/FontAwesome';

// init WebRTC
const RTC_CONFIGURATION = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' }, // Google STUN server
  ],
};

const App = () => {
  const [connectStatus, setConnectStatus] = useState('notConnect'); // notConnect, connecting, connected
  const [peerConnection, setPeerConnection] = useState(null);
  const [dataChannel, setDataChannel] = useState(null);
  const [outputText, setOutputText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const localStreamRef = useRef(null);
  const outputScrollViewRef = useRef(null);

  useEffect(() => {
    requestAudioPermission();
    
    return () => {
      disconnectWebSocket();
    };
  }, []);

  useEffect(() => {
    // Scroll to bottom when output text changes
    if (outputScrollViewRef.current) {
      outputScrollViewRef.current.scrollToEnd({ animated: true });
    }
  }, [outputText]);

  //Request Audio Permission
  const requestAudioPermission = async () => {
    try {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        {
          title: 'Microphone Permission',
          message: 'This app needs access to your microphone to make calls.',
          buttonNeutral: 'Ask Me Later',
          buttonNegative: 'Cancel',
          buttonPositive: 'OK',
        }
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        console.error('Microphone permission denied');
      }
    } catch (err) {
      console.error('Failed to request microphone permission', err);
    }
  };

  // Setup InCallManager for Bluetooth with SCO
  const setupBluetoothAudio = async () => {
    try {
      console.log('🎧 Setting up Bluetooth SCO audio...');
      
      // Initialize InCallManager with proper audio setup for SCO
      InCallManager.start({ 
        media: 'audio', 
        auto: false, 
        ringback: '' 
      });
      
      console.log('✅ InCallManager started for Bluetooth audio');
      
      // Force audio routing to Bluetooth if available
      InCallManager.setSpeakerphoneOn(false);
      
      // Choose Bluetooth audio route (this automatically enables SCO on most devices)
      setTimeout(() => {
        InCallManager.chooseAudioRoute('BLUETOOTH');
        console.log('📡 Audio route set to BLUETOOTH (SCO enabled)');
      }, 1000);
      
      // Additional routing attempts to ensure SCO connection
      setTimeout(() => {
        InCallManager.chooseAudioRoute('BLUETOOTH');
        console.log('🔄 Bluetooth SCO re-initialized after routing');
      }, 2000);
      
    } catch (error) {
      console.error('❌ Error setting up Bluetooth SCO audio:', error);
    }
  };

  // Debug function to check SCO audio routing
  const checkAudioRouting = () => {
    console.log('=== BLUETOOTH SCO AUDIO ROUTING DEBUG ===');
    console.log('📡 Current audio routing status:');
    
    // Force Bluetooth SCO routing again
    InCallManager.setSpeakerphoneOn(false);
    InCallManager.chooseAudioRoute('BLUETOOTH');
    
    setTimeout(() => {
      console.log('🎧 Bluetooth SCO routing attempt completed');
      console.log('✅ SCO should now be active for bidirectional audio');
    }, 500);
  };

  // Force Bluetooth audio route with SCO
  const forceBluetoothRoute = () => {
    console.log('🎧 Forcing Bluetooth SCO audio route...');
    InCallManager.setSpeakerphoneOn(false);
    InCallManager.chooseAudioRoute('BLUETOOTH');
    
    // Multiple attempts for stubborn devices with SCO re-initialization
    setTimeout(() => {
      InCallManager.chooseAudioRoute('BLUETOOTH');
      console.log('🎧 Second Bluetooth SCO routing attempt');
    }, 1000);
    
    setTimeout(() => {
      InCallManager.chooseAudioRoute('BLUETOOTH');
      console.log('🎧 Third Bluetooth SCO routing attempt');
    }, 2000);
    
    // Final SCO connection attempt
    setTimeout(() => {
      InCallManager.chooseAudioRoute('BLUETOOTH');
      console.log('🎧 Final Bluetooth SCO connection attempt');
    }, 3000);
  };

  // Send language configuration to ensure English responses
  const sendLanguageConfiguration = (channel: any) => {
    try {
      const languageConfig = {
        type: 'session.update',
        session: {
          instructions: 'You are a helpful AI assistant. Always respond in English only, regardless of the language the user speaks in. Be concise and natural in your responses. If the user speaks in another language, acknowledge what they said but respond in English.',
          input_audio_transcription: {
            model: 'whisper-1',
            language: 'en' // Force English transcription
          },
          turn_detection: {
            type: 'server_vad',
            threshold: 0.5,
            prefix_padding_ms: 300,
            silence_duration_ms: 200
          },
          temperature: 0.8,
          max_response_output_tokens: 4096
        }
      };
      
      console.log('🌍 Sending language configuration to force English responses');
      channel.send(JSON.stringify(languageConfig));
      
      // Also send a conversation item to set the context
      const contextMessage = {
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'system',
          content: [
            {
              type: 'input_text',
              text: 'Please always respond in English, regardless of the language the user speaks. Be helpful and conversational.'
            }
          ]
        }
      };
      
      setTimeout(() => {
        console.log('📝 Sending system message to enforce English language');
        channel.send(JSON.stringify(contextMessage));
      }, 1000);
      
    } catch (error) {
      console.error('❌ Error sending language configuration:', error);
    }
  };

  //1.OpenAI -- Get Secret Key
  const connectWebSocket = async () => {
    if (connectStatus !== 'notConnect') {
      return;
    }
    setConnectStatus('connecting');

    try {
      // 1. Get WebSocket key
      const secretDict = await getOpenAIWebSocketSecretKey();
      console.log('1.Secret Key:', secretDict);

      // 2. Init RTCPeerConnection
      const pc = new RTCPeerConnection(RTC_CONFIGURATION);
      console.log('2.Init RTCPeerConnection');

      // 3. Setup local audio
      console.log('3.Setup local audio');
      
      // Setup Bluetooth audio BEFORE getting user media
      await setupBluetoothAudio();
      
      // Configure audio constraints to prefer Bluetooth
      const audioConstraints = {
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          // Add constraints that help with Bluetooth audio
          channelCount: 1,
          sampleRate: 16000,
          sampleSize: 16
        }
      };

      const localStream = await mediaDevices.getUserMedia(audioConstraints);

      if (!localStream || localStream.getTracks().length === 0) {
        console.error('No audio tracks found in the local stream');
        setConnectStatus('notConnect');
        return;
      } else {
        localStream.getTracks().forEach((track) => {
          console.log('local track:', track);
          console.log('track settings:', track.getSettings());
        });
      }

      localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
      localStreamRef.current = localStream;

      pc.ontrack = (event: any) => {
        console.log('Remote audio track received:', event.streams[0]);
        // Configure audio output for Bluetooth
        if (event.streams[0]) {
          // Set audio mode to communication for better Bluetooth performance
          InCallManager.setAudioMode('COMMUNICATION');
          InCallManager.setSpeakerphoneOn(false);
          
          // Force Bluetooth route again when receiving audio
          setTimeout(() => {
            InCallManager.chooseAudioRoute('BLUETOOTH');
            console.log('Audio output routed to BLUETOOTH for incoming stream');
          }, 500);
        }
      };

      // 4. Create data channel
      console.log('4.Create data channel');
      const channel = pc.createDataChannel('oai-events', { ordered: true });
      channel.onopen = () => { 
        console.log('Data channel is open');
        // Send language configuration when channel opens
        sendLanguageConfiguration(channel);
      };
      channel.onmessage = (event) => {
        console.log('Received message:', event.data);
        handleOpenAIEvent(event);
      };

      setPeerConnection(pc);
      setDataChannel(channel);

      // 5. Create SDP Offer
      console.log('5.Create SDP Offer and connect backend');
      let sessionConstraints = {
        mandatory: {
          OfferToReceiveAudio: true,
          OfferToReceiveVideo: false,
          VoiceActivityDetection: true,
        },
      };
      const offer = await pc.createOffer(sessionConstraints);
      console.log('Generated SDP Offer:', offer.sdp);

      // Validate SDP Offer
      if (!offer.sdp || !offer.sdp.includes('m=audio')) {
        console.error('Invalid SDP Offer, missing audio track:', offer.sdp);
        setConnectStatus('notConnect');
        return;
      }

      // 6. Set Local Description
      console.log('6.Set Local Description');
      try {
        var rsd = new RTCSessionDescription(offer);
        await pc.setLocalDescription(rsd);
        console.log('Local description set successfully');
      } catch (error) {
        console.error('Error setting local description:', error);
        setConnectStatus('notConnect');
        return;
      }

      // 7. Send SDP to Open AI
      console.log('7.Send SDP to Open AI');
      const clientSecret = secretDict?.client_secret?.value;
      if (clientSecret) {
        await sendSDPToServer(pc, offer, clientSecret);
        setConnectStatus('connected');
      } else {
        console.error('Client secret is missing');
        setConnectStatus('notConnect');
      }
    } catch (error) {
      console.error('Error during WebRTC connection:', error);
      setConnectStatus('notConnect');
    }
  };

  // Get Secret Key with English language configuration
  const getOpenAIWebSocketSecretKey = async () => {
    const url = 'https://api.openai.com/v1/realtime/sessions';
    // TODO: Move this to environment variables or secure backend
    // SECURITY WARNING: Never commit API keys to version control
    // IMPORTANT: Replace 'YOUR_OPENAI_API_KEY_HERE' with your actual API key
    const OPENAI_API_KEY = 'YOUR_OPENAI_API_KEY_HERE';

    const body = {
      model: 'gpt-4o-mini-realtime-preview-2024-12-17',
      voice: 'alloy',
      // Add explicit language and instruction configuration
      modalities: ['text', 'audio'],
      instructions: 'You are a helpful AI assistant. Always respond in English only, regardless of the language the user speaks in. Be concise and natural in your responses.',
      input_audio_format: 'pcm16',
      output_audio_format: 'pcm16',
      input_audio_transcription: {
        model: 'whisper-1'
      },
      turn_detection: {
        type: 'server_vad',
        threshold: 0.5,
        prefix_padding_ms: 300,
        silence_duration_ms: 200
      },
      tools: [],
      tool_choice: 'auto',
      temperature: 0.8,
      max_response_output_tokens: 4096
    };

    console.log('🌍 Sending OpenAI session config with English language settings:', body);

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch secret key: ${response.statusText}`);
    }

    const result = await response.json();
    console.log('✅ OpenAI session created with English language settings');
    return result;
  };

  // Send SDP to service
  const sendSDPToServer = async (pc, offer, clientSecret) => {
    console.log('Send SDP to service');
    const url = 'https://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview-2024-12-17';

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${clientSecret}`,
        'Content-Type': 'application/sdp',
      },
      body: offer.sdp,
    });

    if (!response.ok) {
      throw new Error(`Failed to send SDP to server: ${response.statusText}`);
    }

    const remoteSDP = await response.text();
    console.log('remoteSDP', remoteSDP);

    const remoteDescription = new RTCSessionDescription({ type: 'answer', sdp: remoteSDP });
    console.log('remoteDescription', remoteDescription);
    await pc.setRemoteDescription(remoteDescription);

    console.log('Remote SDP set successfully');
  };

  // disconnect
  const disconnectWebSocket = () => {
    // Clean up InCallManager and stop SCO first
    console.log('🛑 Stopping InCallManager and Bluetooth SCO...');
    InCallManager.stop();
    console.log('✅ InCallManager stopped (SCO disconnected)');
    
    if (peerConnection) {
      (peerConnection as any).close();
      setPeerConnection(null);
    }
    if (dataChannel) {
      (dataChannel as any).close();
      setDataChannel(null);
    }
    if (localStreamRef.current) {
      (localStreamRef.current as any).getTracks().forEach((track: any) => track.stop());
      localStreamRef.current = null;
    }
    setConnectStatus('notConnect');
    setIsListening(false);
  };

  //OpenAI Event
  const handleOpenAIEvent = async (event: any) => {
    const message = JSON.parse(event.data);
    const { type } = message;
    switch (type) {
      case 'input_audio_buffer.speech_started':
        setIsListening(true);
        break;
      case 'input_audio_buffer.speech_stopped':
        setIsListening(false);
        break;
      case 'input_audio_buffer.committed':
        setIsListening(false);
        // Add user's speech to the conversation
        if (message.text && message.text.trim()) {
          setOutputText(prevText => {
            const newText = prevText ? `${prevText}\n\nYou: ${message.text}` : `You: ${message.text}`;
            return newText;
          });
        }
        break;
      case 'response.audio_transcript.done':
        setOutputText(prevText => {
          // If there's already content, add a line break first
          const newText = prevText ? `${prevText}\n\nNoise AI: ${message.transcript}` : `Noise AI: ${message.transcript}`;
          return newText;
        });
        break;
    }
  };

  const renderConnectButton = () => {
    if (connectStatus === 'notConnect') {
      return (
        <TouchableOpacity
          style={styles.connectButton}
          onPress={connectWebSocket}
        >
          <Icon name="plug" size={24} color="#FFFFFF" />
          <Text style={styles.buttonText}>Connect to AI</Text>
        </TouchableOpacity>
      );
    } else if (connectStatus === 'connecting') {
      return (
        <TouchableOpacity style={[styles.connectButton, styles.connectingButton]} disabled>
          <ActivityIndicator size="small" color="#FFFFFF" />
          <Text style={styles.buttonText}>Connecting...</Text>
        </TouchableOpacity>
      );
    } else {
      return (
        <TouchableOpacity
          style={[styles.connectButton, styles.disconnectButton]}
          onPress={disconnectWebSocket}
        >
          <Icon name="times-circle" size={24} color="#FFFFFF" />
          <Text style={styles.buttonText}>Disconnect</Text>
        </TouchableOpacity>
      );
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#f5f5f7" />
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Noise Smart Assistant</Text>
          <Text style={styles.subtitle}>Your Voice-Powered Companion</Text>
        </View>

        <View style={styles.outputContainer}>
          <View style={styles.outputHeader}>
            <Text style={styles.outputTitle}>Conversation</Text>
            {connectStatus === 'connected' && (
              <View style={styles.statusContainer}>
                <View style={[styles.statusIndicator, isListening ? styles.listening : styles.notListening]} />
                <Text style={styles.statusText}>{isListening ? 'Listening...' : 'Ready'}</Text>
              </View>
            )}
          </View>
          
          <ScrollView 
            style={styles.outputTextContainer}
            ref={outputScrollViewRef}
            contentContainerStyle={styles.outputTextContent}
          >
            {outputText ? (
              <Text style={styles.outputText}>{outputText}</Text>
            ) : (
              <Text style={styles.placeholderText}>
                {connectStatus === 'connected' 
                  ? 'Start speaking to see your conversation here...' 
                  : 'Connect to the AI assistant to start a conversation'}
              </Text>
            )}
          </ScrollView>
        </View>

        <View style={styles.buttonContainer}>
          {renderConnectButton()}
          {connectStatus === 'connected' && (
            <View style={styles.actionButtonsContainer}>
              <TouchableOpacity
                style={[styles.connectButton, styles.bluetoothButton]}
                onPress={forceBluetoothRoute}
              >
                <Icon name="bluetooth" size={20} color="#FFFFFF" />
                <Text style={styles.buttonText}>Force Bluetooth</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.connectButton, styles.languageButton]}
                onPress={() => dataChannel && sendLanguageConfiguration(dataChannel)}
              >
                <Icon name="language" size={20} color="#FFFFFF" />
                <Text style={styles.buttonText}>Force English</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            {connectStatus === 'connected' 
              ? 'Voice activated · Speak naturally' 
              : 'Noise Smart Technology'}
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#f5f5f7',
  },
  container: {
    flex: 1,
    padding: 16,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1c1c1e',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 16,
    color: '#636366',
  },
  outputContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 4,
    overflow: 'hidden',
  },
  outputHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e5ea',
  },
  outputTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1c1c1e',
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusIndicator: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 6,
  },
  listening: {
    backgroundColor: '#34c759',
  },
  notListening: {
    backgroundColor: '#8e8e93',
  },
  statusText: {
    fontSize: 14,
    color: '#636366',
  },
  outputTextContainer: {
    flex: 1,
  },
  outputTextContent: {
    padding: 16,
    flexGrow: 1,
  },
  outputText: {
    fontSize: 16,
    color: '#1c1c1e',
    lineHeight: 24,
  },
  placeholderText: {
    fontSize: 16,
    color: '#8e8e93',
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: 40,
  },
  buttonContainer: {
    marginTop: 24,
    marginBottom: 16,
  },
  actionButtonsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 8,
  },
  connectButton: {
    backgroundColor: '#007AFF',
    borderRadius: 12,
    paddingVertical: 16,
    paddingHorizontal: 24,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  connectingButton: {
    backgroundColor: '#8e8e93',
  },
  disconnectButton: {
    backgroundColor: '#FF3B30',
  },
  bluetoothButton: {
    backgroundColor: '#007AFF',
    marginTop: 8,
    flex: 1,
  },
  languageButton: {
    backgroundColor: '#34C759',
    marginTop: 8,
    flex: 1,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '600',
    marginLeft: 8,
  },
  footer: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  footerText: {
    fontSize: 14,
    color: '#8e8e93',
  },
});

export default App;