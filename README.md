<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# VidCloud Study

A local-first educational batch, video, notes, quiz, and workspace manager.

## Integrated AI features

- Model-agnostic study chatbot with separate text, vision, code, and custom model profiles
- Workspace Helper with local answers for active batches, pending DPPs, bookmarks, and timestamped notes
- User-configurable OpenAI-style chat endpoints and bearer-token authentication
- Multimodal text-and-image message payloads for vision-capable endpoints
- Per-model chat histories, model switching, reset/clear controls, and connector settings
- Custom chatbot handler support through the `onSendMessage` component prop

The app does not include a built-in hosted AI provider or server-side API key. Configure an external compatible endpoint in the chatbot Connector Settings.

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Run the app:
   `npm run dev`
