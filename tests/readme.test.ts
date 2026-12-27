import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
const manifest = readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');

// The text under a heading (its title given whole, e.g. '### Audio Mixer'), up to the next
// heading of any level; lines inside ``` fences are never taken as headings.
function section(heading: string): string {
  const lines = readme.split(/\r?\n/);
  let inFence = false;
  let start = -1;
  let end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trimStart().startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !/^#{1,6} /.test(line)) continue;
    if (start === -1) {
      if (line.trim() === heading) start = i + 1;
    } else {
      end = i;
      break;
    }
  }
  expect(start, `README.md has no heading "${heading}"`).not.toBe(-1);
  return lines.slice(start, end).join('\n').trim();
}

// The list items of a section, their "- " marker removed.
function items(heading: string): string[] {
  return section(heading)
    .split(/\r?\n/)
    .filter((line) => /^\s*[-*] /.test(line))
    .map((line) => line.replace(/^\s*[-*] /, '').trim());
}

describe('README.md', () => {
  // Mixer
  // Given: README.md.
  // When: I read the Audio Mixer list (the text under "### Audio Mixer", its intro line included).
  // Then: it reads "Mute tracks" and "Set when each track starts, with a fade in and a fade out"
  //   (an "(on playback)" after the fades allowed); "solo", "transitions", "effects" are gone from it.
  // Clauses:
  //  - "Mute tracks" is one item: toContain on the items, exact.
  //  - the fades line is one item, starting with the decided words (so "(on playback)" may follow).
  //  - solo / transitions / effects, any case, appear nowhere in the section's whole text, the
  //    intro line ("Multi-track audio editor with effects:" today) included.
  // Cheapest wrong change: replacing the two items and keeping the intro "with effects":
  // refused by the absence checks on the whole section.
  it('lists only what the mixer does', () => {
    const list = items('### Audio Mixer');
    expect(list).toContain('Mute tracks');
    expect(
      list.some((item) => item.startsWith('Set when each track starts, with a fade in and a fade out')),
      list.join('\n'),
    ).toBe(true);
    const text = section('### Audio Mixer');
    for (const word of [/\bsolo\b/i, /transitions/i, /effects/i]) {
      expect(text, String(word)).not.toMatch(word);
    }
  });

  // Loop Station
  // Given: README.md.
  // When: I read the Loop Station list.
  // Then: "Metronome support" and "Quantization options" are gone; the other lines stay.
  // Clauses:
  //  - both lines gone and the two others kept, word for word: the items equal exactly the two
  //    kept lines, in order.
  //  - the intro line stays: "Record and layer loops in real-time:" still opens the section.
  //  - neither word anywhere in the README: no "Metronome", no "Quantization".
  // Cheapest wrong change: removing every line: refused by the exact list.
  it('lists the loop station without metronome and quantization', () => {
    const text = section('### Loop Station');
    expect(text.split(/\r?\n/)[0]).toBe('Record and layer loops in real-time:');
    expect(items('### Loop Station')).toEqual([
      'Create beats and melodies by stacking audio loops',
      'Adjustable tempo (BPM)',
    ]);
    expect(readme).not.toMatch(/Metronome/i);
    expect(readme).not.toMatch(/Quantization/i);
  });

  // Node
  // Given: README.md.
  // When: I read the prerequisites (the items under "### Prerequisites").
  // Then: they read "Node.js 22.12 or newer" and "npm".
  // Clauses:
  //  - each is one item, exact: toContain on the items.
  //  - the old ones are gone: no "Node.js 18" and no "npm or yarn" in the README.
  // Cheapest wrong change: adding the Node line and keeping "Node.js 18+": refused.
  it('asks for Node.js 22.12 and npm', () => {
    const list = items('### Prerequisites');
    expect(list).toContain('Node.js 22.12 or newer');
    expect(list).toContain('npm');
    expect(readme).not.toContain('Node.js 18');
    expect(readme).not.toContain('npm or yarn');
  });

  // Java
  // Given: README.md.
  // When: I read the prerequisites.
  // Then: they name "JDK 21" for the Android build, and say current Android Studio brings it.
  // Clauses:
  //  - JDK 21 is a prerequisite: an item of the prerequisites holds "JDK 21".
  //  - that same item says Android Studio brings it ("Android Studio brings it").
  // Cheapest wrong change: "JDK 21" written elsewhere in the README: refused, the item is read.
  it('names JDK 21 for the Android build', () => {
    const list = items('### Prerequisites');
    const jdk = list.filter((item) => item.includes('JDK 21'));
    expect(jdk, list.join('\n')).toHaveLength(1);
    expect(jdk[0]).toMatch(/Android Studio brings it/i);
  });

  // Permissions
  // Given: README.md, and the manifest's uses-permission entries (read from the manifest, so a
  //   permission added later fails this test).
  // When: I read the permissions (the items under "## Permissions").
  // Then: each of the manifest's permissions is listed with what it is for, and the two storage
  //   ones say up to which Android version they apply.
  // Clauses:
  //  - each listed: an item holds the permission's name (RECORD_AUDIO, ...).
  //  - with what it is for: that item holds more than the name, and for the five of today the
  //    purpose decided: recording for the audio ones, Capacitor for INTERNET, export/import for storage.
  //  - up to which version, the bound with its direction: the item of a permission with
  //    maxSdkVersion 28 says "Android 9 and older" (or "or older", "and below", "or earlier",
  //    "up to Android 9"), with 32 the same for "Android 12L". "Android 9 and newer" is refused.
  // Cheapest wrong change: the names listed bare, or the bound written the wrong way: refused.
  it('lists every permission of the manifest with its use', () => {
    const declared = [
      ...manifest.matchAll(/<uses-permission\b([^>]*)>/g),
    ].map((match) => ({
      name: /android:name="android\.permission\.([A-Z_]+)"/.exec(match[1])![1],
      maxSdk: /android:maxSdkVersion="(\d+)"/.exec(match[1])?.[1],
    }));
    expect(declared.length).toBeGreaterThanOrEqual(5);

    const list = items('## Permissions');
    const purpose: Record<string, RegExp[]> = {
      RECORD_AUDIO: [/record/i],
      MODIFY_AUDIO_SETTINGS: [/record/i],
      INTERNET: [/Capacitor/],
      WRITE_EXTERNAL_STORAGE: [/export/i],
      READ_EXTERNAL_STORAGE: [/import/i],
    };
    const version: Record<string, string> = { '28': 'Android 9', '32': 'Android 12L' };
    const upTo = (v: string): RegExp => {
      const esc = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(
        `(${esc}(?![\\w.])\\s*(and|or)\\s+(older|below|earlier|lower)|(up to|through|until)\\s+${esc}(?![\\w.]))`,
        'i',
      );
    };

    for (const { name, maxSdk } of declared) {
      const item = list.find((line) => new RegExp(`\\b${name}\\b`).test(line));
      expect(item, `${name} is not listed under Permissions:\n${list.join('\n')}`).toBeDefined();
      const rest = item!.replace(/android\.permission\./g, '').replace(/\b[A-Z_]{4,}\b/g, '');
      expect(/[a-z]{3,}/i.test(rest), `${name} has no use given: ${item}`).toBe(true);
      for (const pattern of purpose[name] ?? []) {
        expect(item, name).toMatch(pattern);
      }
      if (maxSdk) {
        expect(item, `${name} (maxSdkVersion ${maxSdk})`).toMatch(upTo(version[maxSdk] ?? `API ${maxSdk}`));
      }
    }
  });

  // Nothing else moves
  // Given: README.md.
  // When: I compare it with today's.
  // Then: the Ringtone Maker list, the tech stack, the commands, the project structure and the
  //   licence are unchanged.
  // Clauses: each of the five sections equals, line for line, its text of today.
  // Kept as today: passes on the base and must keep passing.
  it('keeps the other sections as they are', () => {
    expect(section('### Ringtone Maker')).toBe(
      [
        'Cut and trim audio files to create the perfect ringtone. Features include:',
        '- Waveform visualization',
        '- Precise start/end selection',
        '- Fade in/out effects',
        '- Export to MP3 or WAV',
      ].join('\n'),
    );
    expect(section('## Tech Stack')).toBe(
      [
        '- **Frontend**: React 19, TypeScript',
        '- **Styling**: TailwindCSS 4',
        '- **State Management**: Zustand',
        '- **Audio Processing**: Tone.js, WaveSurfer.js, LameJS',
        '- **Mobile**: Capacitor (Android)',
        '- **Build Tool**: Vite 7',
        '- **Internationalization**: i18next (English, French)',
      ].join('\n'),
    );
    expect(section('### Installation')).toBe(
      [
        '```bash',
        '# Clone the repository',
        'git clone https://github.com/JN0V/CutnLoop.git',
        'cd CutnLoop',
        '',
        '# Install dependencies',
        'npm install',
        '',
        '# Start development server',
        'npm run dev',
        '```',
      ].join('\n'),
    );
    expect(section('### Building for Production')).toBe(
      [
        '```bash',
        '# Build web assets',
        'npm run build',
        '',
        '# Sync with Capacitor',
        'npx cap sync',
        '',
        '# Open Android Studio',
        'npx cap open android',
        '```',
      ].join('\n'),
    );
    expect(section('## Project Structure')).toBe(
      [
        '```',
        'CutnLoop/',
        '├── src/',
        '│   ├── components/     # Reusable UI components',
        '│   ├── features/       # Feature modules (home, ringtone, mixer, looper)',
        '│   ├── hooks/          # Custom React hooks',
        '│   ├── i18n/           # Internationalization',
        '│   ├── services/       # Audio services',
        '│   ├── stores/         # Zustand stores',
        '│   └── types/          # TypeScript types',
        '├── android/            # Capacitor Android project',
        '└── public/             # Static assets',
        '```',
      ].join('\n'),
    );
    expect(section('## License')).toBe(
      'This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.',
    );
  });
});
