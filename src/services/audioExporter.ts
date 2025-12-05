import lamejs from '@breezystack/lamejs';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';

export type ExportFormat = 'wav' | 'mp3';

interface ExportOptions {
  startTime: number;
  endTime: number;
  fadeIn: number;
  fadeOut: number;
  format: ExportFormat;
  filename: string;
  quality?: number; // For MP3: 128, 192, 256, 320 kbps
}

export async function exportAudio(
  audioUrl: string,
  options: ExportOptions
): Promise<void> {
  console.log('[CutnLoop Export] exportAudio called with:', options);
  const { startTime, endTime, fadeIn, fadeOut, format, filename, quality = 192 } = options;
  const duration = endTime - startTime;
  console.log('[CutnLoop Export] Duration:', duration, 'Format:', format);

  // Create offline context for rendering
  const sampleRate = 44100;
  const offlineContext = new OfflineAudioContext(
    2, // stereo
    Math.ceil(duration * sampleRate),
    sampleRate
  );

  // Fetch and decode audio
  const response = await fetch(audioUrl);
  const arrayBuffer = await response.arrayBuffer();
  const audioBuffer = await offlineContext.decodeAudioData(arrayBuffer);

  // Create source
  const source = offlineContext.createBufferSource();
  source.buffer = audioBuffer;

  // Create gain for fades
  const gainNode = offlineContext.createGain();
  
  // Apply fade in
  if (fadeIn > 0) {
    gainNode.gain.setValueAtTime(0, 0);
    gainNode.gain.linearRampToValueAtTime(1, fadeIn);
  } else {
    gainNode.gain.setValueAtTime(1, 0);
  }

  // Apply fade out
  if (fadeOut > 0) {
    gainNode.gain.setValueAtTime(1, duration - fadeOut);
    gainNode.gain.linearRampToValueAtTime(0, duration);
  }

  // Connect nodes
  source.connect(gainNode);
  gainNode.connect(offlineContext.destination);

  // Start playback from the selection start
  source.start(0, startTime, duration);

  // Render
  console.log('[CutnLoop Export] Starting offline rendering...');
  const renderedBuffer = await offlineContext.startRendering();
  console.log('[CutnLoop Export] Rendered buffer:', renderedBuffer.length, 'samples');

  let blob: Blob;
  let extension: string;

  console.log('[CutnLoop Export] Converting to format:', format);
  if (format === 'mp3') {
    console.log('[CutnLoop Export] Calling audioBufferToMp3...');
    try {
      blob = audioBufferToMp3(renderedBuffer, quality);
      console.log('[CutnLoop Export] MP3 blob created:', blob.size, 'bytes');
    } catch (mp3Error) {
      console.error('[CutnLoop Export] MP3 encoding failed:', mp3Error);
      throw mp3Error;
    }
    extension = 'mp3';
  } else {
    console.log('[CutnLoop Export] Calling audioBufferToWav...');
    const wav = audioBufferToWav(renderedBuffer);
    blob = new Blob([wav], { type: 'audio/wav' });
    console.log('[CutnLoop Export] WAV blob created:', blob.size, 'bytes');
    extension = 'wav';
  }

  // Save file
  const fullFilename = `${filename}.${extension}`;
  console.log('[CutnLoop Export] Saving file:', fullFilename);
  await saveFileToDevice(blob, fullFilename);
  console.log('[CutnLoop Export] Done!');
}

// Centralized file saving function - used by all exports
export async function saveFileToDevice(blob: Blob, filename: string): Promise<void> {
  console.log('[CutnLoop Export] Starting save:', filename);
  console.log('[CutnLoop Export] Blob size:', blob.size, 'type:', blob.type);
  console.log('[CutnLoop Export] Is native:', Capacitor.isNativePlatform());
  console.log('[CutnLoop Export] Platform:', Capacitor.getPlatform());
  
  if (Capacitor.isNativePlatform()) {
    try {
      const base64 = await blobToBase64(blob);
      console.log('[CutnLoop Export] Base64 length:', base64.length);
      
      // Try External Storage first (visible in file managers)
      const externalPath = `Download/CutnLoop/${filename}`;
      console.log('[CutnLoop Export] Trying ExternalStorage:', externalPath);
      
      try {
        const result = await Filesystem.writeFile({
          path: externalPath,
          data: base64,
          directory: Directory.ExternalStorage,
          recursive: true,
        });
        console.log('[CutnLoop Export] SUCCESS ExternalStorage:', result.uri);
        alert(`✅ Saved to:\nDownload/CutnLoop/${filename}\n\nFull path: ${result.uri}`);
        return;
      } catch (extError) {
        console.log('[CutnLoop Export] ExternalStorage failed:', extError);
      }
      
      // Fallback to Documents
      const docsPath = `CutnLoop/${filename}`;
      console.log('[CutnLoop Export] Trying Documents:', docsPath);
      
      const result = await Filesystem.writeFile({
        path: docsPath,
        data: base64,
        directory: Directory.Documents,
        recursive: true,
      });
      console.log('[CutnLoop Export] SUCCESS Documents:', result.uri);
      alert(`✅ Saved to:\nDocuments/CutnLoop/${filename}\n\nFull path: ${result.uri}`);
    } catch (error) {
      console.error('[CutnLoop Export] FAILED:', error);
      alert(`❌ Save failed:\n${error}`);
    }
  } else {
    // On web, use download link
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64 = (reader.result as string).split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function audioBufferToMp3(buffer: AudioBuffer, kbps: number): Blob {
  console.log('[CutnLoop MP3] Starting encoding...');
  console.log('[CutnLoop MP3] lamejs available:', typeof lamejs);
  console.log('[CutnLoop MP3] Mp3Encoder available:', typeof lamejs?.Mp3Encoder);
  console.log('[CutnLoop MP3] Buffer:', buffer.numberOfChannels, 'ch,', buffer.sampleRate, 'Hz,', buffer.length, 'samples');
  
  if (!lamejs || !lamejs.Mp3Encoder) {
    throw new Error('lamejs MP3 encoder not available');
  }
  
  try {
    const numChannels = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const samples = buffer.length;

    console.log('[CutnLoop MP3] Converting to Int16...');
    const leftChannel = floatTo16BitPCM(buffer.getChannelData(0));
    const rightChannel = numChannels > 1 
      ? floatTo16BitPCM(buffer.getChannelData(1)) 
      : leftChannel;
    console.log('[CutnLoop MP3] Int16 conversion done');

    console.log('[CutnLoop MP3] Creating encoder with', kbps, 'kbps');
    const mp3encoder = new lamejs.Mp3Encoder(numChannels, sampleRate, kbps);
    const mp3Data: Uint8Array[] = [];

    const blockSize = 1152;
    let processedBlocks = 0;
    const totalBlocks = Math.ceil(samples / blockSize);
    
    console.log('[CutnLoop MP3] Encoding', totalBlocks, 'blocks...');
    
    for (let i = 0; i < samples; i += blockSize) {
      const leftChunk = leftChannel.subarray(i, i + blockSize);
      const rightChunk = rightChannel.subarray(i, i + blockSize);
      
      const mp3buf = mp3encoder.encodeBuffer(leftChunk, rightChunk);
      if (mp3buf.length > 0) {
        mp3Data.push(new Uint8Array(mp3buf));
      }
      
      processedBlocks++;
      if (processedBlocks % 1000 === 0) {
        console.log('[CutnLoop MP3] Progress:', Math.round(processedBlocks / totalBlocks * 100), '%');
      }
    }

    console.log('[CutnLoop MP3] Flushing...');
    const mp3buf = mp3encoder.flush();
    if (mp3buf.length > 0) {
      mp3Data.push(new Uint8Array(mp3buf));
    }

    console.log('[CutnLoop MP3] Done! Total chunks:', mp3Data.length);
    const blob = new Blob(mp3Data as BlobPart[], { type: 'audio/mp3' });
    console.log('[CutnLoop MP3] Blob size:', blob.size);
    
    if (blob.size === 0) {
      throw new Error('MP3 encoding produced empty file');
    }
    
    return blob;
  } catch (error) {
    console.error('[CutnLoop MP3] ENCODING FAILED:', error);
    throw error;
  }
}

function floatTo16BitPCM(float32Array: Float32Array): Int16Array {
  const int16Array = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
  }
  return int16Array;
}

function audioBufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;

  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;

  const dataLength = buffer.length * blockAlign;
  const bufferLength = 44 + dataLength;

  const arrayBuffer = new ArrayBuffer(bufferLength);
  const view = new DataView(arrayBuffer);

  // WAV header
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataLength, true);

  // Write audio data
  const channels: Float32Array[] = [];
  for (let i = 0; i < numChannels; i++) {
    channels.push(buffer.getChannelData(i));
  }

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let channel = 0; channel < numChannels; channel++) {
      const sample = Math.max(-1, Math.min(1, channels[channel][i]));
      const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, intSample, true);
      offset += 2;
    }
  }

  return arrayBuffer;
}

function writeString(view: DataView, offset: number, string: string): void {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

// Export AudioBuffer with format choice - used by Mixer and Looper
export async function exportAudioBuffer(
  buffer: AudioBuffer,
  filename: string,
  format: ExportFormat,
  quality: number = 192
): Promise<void> {
  console.log('[CutnLoop Export] exportAudioBuffer called');
  console.log('[CutnLoop Export] Buffer:', buffer.numberOfChannels, 'ch,', buffer.sampleRate, 'Hz,', buffer.length, 'samples');
  console.log('[CutnLoop Export] Filename:', filename, 'Format:', format);
  
  let blob: Blob;
  let extension: string;

  if (format === 'mp3') {
    console.log('[CutnLoop Export] Starting MP3 encoding...');
    try {
      blob = audioBufferToMp3(buffer, quality);
      console.log('[CutnLoop Export] MP3 blob size:', blob.size);
    } catch (err) {
      console.error('[CutnLoop Export] MP3 encoding error:', err);
      throw err;
    }
    extension = 'mp3';
  } else {
    console.log('[CutnLoop Export] Starting WAV encoding...');
    const wav = audioBufferToWav(buffer);
    blob = new Blob([wav], { type: 'audio/wav' });
    console.log('[CutnLoop Export] WAV blob size:', blob.size);
    extension = 'wav';
  }

  const fullFilename = `${filename}.${extension}`;
  console.log('[CutnLoop Export] Saving:', fullFilename);
  await saveFileToDevice(blob, fullFilename);
}
