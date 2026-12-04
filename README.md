# Comic Creator Pro

A React/Vite and Express comic studio with Supabase passwordless authentication, private cloud storage, account-based generation limits, and OpenAI, Venice and Replicate image providers.

## Run locally

1. Use Node.js 26.x.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Add your Supabase and provider settings.
5. Run `npm run dev` and open http://localhost:5173.

## Supabase

- Users sign in with an email magic link through Supabase Auth.
- Comics are stored in `public.comics`; each complete generated page is one row in `public.comic_pages`.
- Page image files are stored privately in `comic-panels`; character references are stored privately in `character-refs`.
- Each user's data is protected by row-level security. Server requests validate the current user's JWT and perform database operations with that identity.
- The browser uses only the Supabase publishable key. No service-role or secret key is used by this app.
- The database limits each signed-in user to 10 page-generation requests per hour.

In Supabase Dashboard → Authentication → URL Configuration, set the Site URL to your app and add:
- `http://localhost:5173/**`
- Your deployed app's callback URL pattern.

## Single-image comic generation

Every Generate action makes one image-generation request and expects one complete comic-page image. The requested 1, 2, 3, 4, 5, 6, 7, 8, 9 or 12 panel layout is described in one master prompt. The app does not generate panels separately and does not stitch independently generated images.

- **OpenAI:** one Responses API request, image generation forced on, parallel tool calls disabled, up to four uploaded references passed as image inputs.
- **Venice without references:** one native `/image/generate` request.
- **Venice with references:** one native `/image/multi-edit` request. The server creates a lightweight, page-sized white PNG canvas in memory, then supplies the assigned character references as additional image inputs. This avoids a preliminary image-generation call. Venice's multi-edit endpoint treats the first image as the base and the remaining images as references/layers; the usable reference count is limited by the selected model's advertised input-image limit.
- **Replicate:** one prediction using the configured model. The default configuration uses `black-forest-labs/flux-2-dev`, with up to four character references passed through the `input_images` field.

The app stores one final image and one `comic_pages` row per generated page. Exact panel geometry, facial fidelity, and speech-bubble typography depend on the selected model and its reference-image capabilities. A single request does not guarantee perfect character identity or exact panel count.

## Character identity references

- Up to four reference images can be assigned to Character 1, Character 2 or a shared scene, with a view label (face, profile, full body, outfit, pose or environment).
- OpenAI receives reference images directly as image inputs.
- Venice receives a blank comic-page canvas followed by up to the selected edit model's supported number of references. The default model ID is `qwen-edit`, a Venice compatibility alias for its Qwen Edit uncensored model. Venice's multi-edit workflow is image editing, not a dedicated identity-conditioned text-to-image endpoint; the model may interpret the blank canvas and references differently from a purpose-built reference-guided generator.
- Replicate receives reference images through the configured model input key, defaulting to `input_images`. The default FLUX.2 Dev model supports up to five input images.
- Newly uploaded references are temporarily placed in the private `character-refs` bucket and shared with providers through one-hour signed URLs. Temporary files are removed after generation/polling completes. Saved character references remain in private storage.

## Provider configuration

At least one server-side key is required:

- OpenAI: `OPENAI_API_KEY`, optional `OPENAI_RESPONSE_MODEL`.
- Venice: `VENICE_API_KEY`, optional `VENICE_IMAGE_MODEL` and `VENICE_REFERENCE_EDIT_MODEL`.
- Replicate: `REPLICATE_API_TOKEN`, `REPLICATE_MODEL_OWNER`, `REPLICATE_MODEL_NAME`, and optional model-specific input JSON, reference input key and version.

The example Replicate configuration uses FLUX.2 Dev with `disable_safety_checker: true`. This disables that model's output safety checker only; it does not override provider terms, upstream model restrictions, or applicable law. Venice uses `safe_mode: false` for image generation and reference editing; Venice/model content-policy enforcement may still reject a request.

OpenAI API usage is billed separately from ChatGPT subscriptions. Venice and Replicate usage is charged by those providers. Never commit provider keys to GitHub or browser environment variables; set them as encrypted server environment variables.

## Security

- All depicted characters must be clearly adults.
- Intimate scenarios must be consensual.
- Adult-mode UI settings do not override provider or model policies.
- Private image links are time-limited signed URLs.
- Beta generation quota is 10 pages per user per hour.

## Creative direction and page composition

- The style library separates art tradition, rendering technique, visual treatment and style preset so they can be combined.
- Character reference assignments and identity-lock instructions are included in the generation brief.
- The default layout is **Adaptive Cinematic (Reference)**: a large opening panel, varied asymmetric panels, occasional diagonal gutters, close-up reaction beats and a visually strong closing panel.
- The layout plan adapts to the selected panel count. Panel count means the number of complete bordered regions on one page, not the number of generated images.
- Model capabilities, resolution, and prompt adherence affect the result. Provider-specific input schemas must be respected when switching Replicate models.


## Story and episode studio

The Story & Episode Studio adds persistent multi-page planning on top of the existing single-image generation engine:

- Create a series with a title, premise and genre.
- Create ordered episodes with synopses.
- Plan individual comic pages with a title, scene beat and dialogue direction.
- Edit, delete and reorder page plans by page number (new pages are appended).
- Generate a planned page through the existing selected provider. Each page remains one complete image-generation request.
- Track planned, generating, generated and failed page states.
- Link a series to a saved Character Library setup. Its saved reference images are reused when generating pages in that series.
- Episode status advances to in-progress and becomes completed when every planned page is generated.
- Generated images remain in the existing comic gallery; storyboard pages store a link to the saved comic record.

### Apply the new migration

Run the SQL migration in Supabase Dashboard → SQL Editor, or apply it with the Supabase CLI:

`supabase/migrations/20261204090000_story_episode_studio.sql`

It creates `comic_series`, `comic_episodes` and `comic_story_pages`, adds user-scoped row-level security policies, indexes, updated-at triggers and a link from a series to an existing `character_sets` record. Existing comic generation and gallery tables are unchanged.

The migration assumes the existing `public.character_sets` and `public.comics` tables from the current Comic Creator Pro database are present.

### Current story-studio boundaries

This release provides story/episode planning and sequential page generation. It does not yet provide a visual drag-and-drop panel editor, per-bubble typography editing, automatic story writing, cross-page AI continuity memory, or a billing/credit wallet. Panel geometry and dialogue rendering remain part of the image model's single-page output.
