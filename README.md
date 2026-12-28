<!-- workline
sources: [package.json, capacitor.config.ts, android/app/src/main/AndroidManifest.xml, src/features, src/i18n/index.ts]
checked: 3cc81b8
judged-in-parts: 71e784f
-->

# CutnLoop

<p align="center">
  <img src="public/logo.svg" alt="CutnLoop Logo" width="120" height="120">
</p>

<p align="center">
  <strong>Create, mix, and loop your audio</strong>
</p>

<p align="center">
  A mobile-first audio editing app built with React, TypeScript, and Capacitor.
</p>

---

## Features

### Ringtone Maker
Cut and trim audio files to create the perfect ringtone. Features include:
- Waveform visualization
- Precise start/end selection
- Fade in/out effects
- Export to MP3 or WAV

### Audio Mixer
Multi-track audio editor:
- Combine multiple audio files
- Individual track volume and pan controls
- Mute tracks
- Set when each track starts, with a fade in and a fade out

### Loop Station
Record and layer loops in real-time:
- Create beats and melodies by stacking audio loops
- Adjustable tempo (BPM)

## Tech Stack

- **Frontend**: React 19, TypeScript
- **Styling**: TailwindCSS 4
- **State Management**: Zustand
- **Audio Processing**: Tone.js, WaveSurfer.js, LameJS
- **Mobile**: Capacitor (Android)
- **Build Tool**: Vite 7
- **Internationalization**: i18next (English, French)

## Getting Started

### Prerequisites

- Node.js 22.12 or newer
- npm
- Android Studio (for Android builds)
- JDK 21 (current Android Studio brings it)

### Installation

```bash
# Clone the repository
git clone https://github.com/JN0V/CutnLoop.git
cd CutnLoop

# Install dependencies
npm install

# Start development server
npm run dev
```

### Building for Production

```bash
# Build web assets
npm run build

# Sync with Capacitor
npx cap sync

# Open Android Studio
npx cap open android
```

### Android APK

Pre-built APK is available in the [Releases](https://github.com/JN0V/CutnLoop/releases) section.

## Project Structure

```
CutnLoop/
├── src/
│   ├── components/     # Reusable UI components
│   ├── features/       # Feature modules (home, ringtone, mixer, looper)
│   ├── hooks/          # Custom React hooks
│   ├── i18n/           # Internationalization
│   ├── services/       # Audio services
│   ├── stores/         # Zustand stores
│   └── types/          # TypeScript types
├── android/            # Capacitor Android project
└── public/             # Static assets
```

## Permissions

The app declares the following Android permissions:
- **RECORD_AUDIO**: for recording audio loops
- **MODIFY_AUDIO_SETTINGS**: for recording audio loops
- **INTERNET**: declared by the Capacitor template; the app sends nothing
- **WRITE_EXTERNAL_STORAGE** (Android 9 and older): for exporting audio files
- **READ_EXTERNAL_STORAGE** (Android 12L and older): for importing audio files

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the project
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request
