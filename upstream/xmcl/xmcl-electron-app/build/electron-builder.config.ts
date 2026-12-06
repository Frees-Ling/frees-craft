/* eslint-disable no-template-curly-in-string */
import { config as dotenv } from 'dotenv'
import type { Configuration } from 'electron-builder'

dotenv()

export const config = {
  productName: 'Frees Craft',
  appId: 'com.freescraft.launcher',
  directories: {
    output: 'build/output',
    buildResources: 'build',
    app: '.',
  },
  protocols: {
    name: 'Frees Craft',
    schemes: ['freescraft'],
  },
  // assign publish for auto-updater
  // set this to your own repo!
  publish: [{
    provider: 'github',
    owner: 'Frees-Ling',
    repo: 'frees-craft',
    private: true,
  }],
  files: [{
    from: 'dist',
    to: '.',
    filter: ['**/*.js', '**/*.ico', '**/*.png', '**/*.webp', '**/*.svg', '*.node', '*.dll', '**/*.html', '**/*.css', '**/*.woff2', '**/*.wasm'],
  }, {
    from: '.',
    to: '.',
    filter: 'package.json',
  }],
  extraResources: [{
    from: 'main/agent-documents',
    to: 'agent-documents',
    filter: ['**/*.md'],
  }],
  artifactName: 'frees-craft-${version}-${platform}-${arch}.${ext}',
  appx: {
    displayName: 'XMCL',
    applicationId: 'xmcl',
    identityName: 'xmcl',
    backgroundColor: 'transparent',
    publisher: process.env.PUBLISHER,
    publisherDisplayName: 'CI010',
    setBuildNumber: true,
  },
  dmg: {
    artifactName: 'frees-craft-${version}-${arch}.${ext}',
    contents: [
      {
        x: 410,
        y: 150,
        type: 'link',
        path: '/Applications',
      },
      {
        x: 130,
        y: 150,
        type: 'file',
      },
    ],
  },
  mac: {
    icon: 'icons/dark.icns',
    darkModeSupport: true,
    category: 'public.app-category.games',
    identity: null,
    hardenedRuntime: false,
    gatekeeperAssess: false,
    target: [
      { target: 'dmg', arch: ['arm64', 'x64'] },
      { target: 'zip', arch: ['arm64', 'x64'] },
    ],
    extendInfo: {
      NSLocalNetworkUsageDescription: 'Frees Craft and Minecraft need access to your local network to discover and connect to LAN games and servers.',
      NSMicrophoneUsageDescription: 'A Minecraft mod wants to access your microphone.',
      NSCameraUsageDescription: 'Please give us access to your camera',
      'com.apple.security.device.audio-input': true,
      'com.apple.security.device.camera': true,
    },
  },
  win: {
    signtoolOptions: {
      certificateFile: undefined as string | undefined,
    },
    icon: 'icons/dark.ico',
    electronLanguages: ['en-US'],
    target: [
      { target: 'nsis', arch: ['x64'] },
      { target: 'portable', arch: ['x64'] },
    ],
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    artifactName: 'frees-craft-${version}-win-${arch}-setup.${ext}',
  },
  portable: {
    artifactName: 'frees-craft-${version}-win-${arch}-portable.${ext}',
  },
  linux: {
    executableName: 'frees-craft',
    electronLanguages: ['en-US'],
    desktop: {
      entry: {
        MimeType: 'x-scheme-handler/freescraft',
        StartupWMClass: 'Frees Craft',
      },
    },
    category: 'Game',
    icon: 'icons/dark.icns',
    artifactName: 'frees-craft-${version}-linux-${arch}.${ext}',
    target: [
      { target: 'AppImage', arch: ['x64', 'arm64'] },
    ],
  },
} satisfies Configuration
