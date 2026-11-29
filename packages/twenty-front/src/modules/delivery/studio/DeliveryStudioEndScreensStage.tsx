import { useMutation } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { useEffect, useMemo, useState } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import {
  ANIMATE_DELIVERY_STUDIO_END_SCREEN,
  APPEND_DELIVERY_STUDIO_END_SCREEN_TO_VIDEO,
  ARCHIVE_DELIVERY_STUDIO_ASSET,
  GENERATE_DELIVERY_STUDIO_END_SCREEN_IMAGE,
  SET_DELIVERY_STUDIO_ASSET_APPROVED,
  UPSERT_DELIVERY_STUDIO_PRESET,
} from '@/delivery/studio/delivery-studio.graphql';
import {
  type StudioAssetDTO,
  type StudioJobDTO,
  type StudioModelSpecDTO,
  type StudioPresetDTO,
  type StudioRoutingMode,
  studioMediaUrl,
} from '@/delivery/studio/delivery-studio.types';

const StyledGrid = styled.div`
  align-items: start;
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(340px, 430px) minmax(0, 1fr);

  @media (max-width: 1120px) {
    grid-template-columns: 1fr;
  }
`;

const StyledCard = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
`;

const StyledSectionHeader = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: space-between;

  h3 {
    color: ${themeCssVariables.font.color.primary};
    font-size: 14px;
    font-weight: 700;
    margin: 0;
  }

  p {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 11px;
    margin: 2px 0 0;
  }
`;

const StyledField = styled.label`
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-direction: column;
  font-size: 11px;
  font-weight: 600;
  gap: 4px;

  input,
  select,
  textarea {
    background: ${themeCssVariables.background.secondary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 8px;
    color: ${themeCssVariables.font.color.primary};
    font-family: inherit;
    font-size: 12px;
    font-weight: 400;
    padding: 7px 10px;
  }

  textarea {
    min-height: 76px;
    resize: vertical;
  }
`;

const StyledRow2 = styled.div`
  display: grid;
  gap: 8px;
  grid-template-columns: 1fr 1fr;
`;

const StyledButtonRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

const StyledPrimaryButton = styled.button`
  background: ${themeCssVariables.font.color.primary};
  border: none;
  border-radius: 8px;
  color: ${themeCssVariables.font.color.inverted};
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  padding: 8px 14px;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
`;

const StyledGhostButton = styled.button`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  font-size: 11px;
  font-weight: 600;
  padding: 6px 10px;

  &:hover:not(:disabled) {
    border-color: ${themeCssVariables.font.color.primary};
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
`;

const StyledFileLabel = styled.label`
  align-items: center;
  background: ${themeCssVariables.background.secondary};
  border: 1px dashed ${themeCssVariables.border.color.strong};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: inline-flex;
  font-size: 11px;
  font-weight: 600;
  gap: 6px;
  padding: 7px 10px;

  input {
    display: none;
  }
`;

const StyledBanner = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.secondary};
  font-size: 12px;
  padding: 8px 10px;

  &[data-tone='error'] {
    border-color: ${themeCssVariables.color.red};
    color: ${themeCssVariables.color.red};
  }

  &[data-tone='success'] {
    border-color: ${themeCssVariables.color.green};
    color: ${themeCssVariables.color.green};
  }
`;

const StyledAssetGrid = styled.div`
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
`;

const StyledAssetCard = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;

const StyledMediaStage = styled.div`
  aspect-ratio: 9 / 14;
  background: #0d0d10;
  display: flex;
  max-height: 300px;
  overflow: hidden;
  position: relative;
  width: 100%;

  img,
  video {
    height: 100%;
    object-fit: contain;
    width: 100%;
  }
`;

const StyledAssetBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
`;

const StyledAssetTitle = styled.div`
  align-items: center;
  display: flex;
  gap: 6px;
  justify-content: space-between;

  strong {
    color: ${themeCssVariables.font.color.primary};
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

const StyledBadge = styled.span`
  background: ${themeCssVariables.background.tertiary};
  border-radius: 999px;
  color: ${themeCssVariables.font.color.secondary};
  font-size: 10px;
  font-weight: 600;
  padding: 2px 7px;
  white-space: nowrap;

  &[data-tone='green'] {
    background: ${themeCssVariables.color.transparent.green2};
    color: ${themeCssVariables.color.green};
  }

  &[data-tone='blue'] {
    background: ${themeCssVariables.color.transparent.blue2};
    color: ${themeCssVariables.color.blue};
  }
`;

const StyledInlineDrawer = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 8px;
`;

const fileToDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

type DeliveryStudioEndScreensStageProps = {
  companyId: string | null;
  companyName: string;
  projectId: string | null;
  imageModels: StudioModelSpecDTO[];
  videoModels: StudioModelSpecDTO[];
  defaultImageModel: string;
  defaultVideoModel: string;
  routingMode: StudioRoutingMode;
  presets: StudioPresetDTO[];
  endScreenImages: StudioAssetDTO[];
  endScreenVideos: StudioAssetDTO[];
  generatedVideos: StudioAssetDTO[];
  activeJobs: StudioJobDTO[];
  selectedVideoAssetId: string | null;
  onRefetch: () => Promise<unknown>;
  onCreatedAppendedVideo?: (assetId: string) => void;
};

export const DeliveryStudioEndScreensStage = ({
  companyId,
  companyName,
  projectId,
  imageModels,
  videoModels,
  defaultImageModel,
  defaultVideoModel,
  routingMode,
  presets,
  endScreenImages,
  endScreenVideos,
  generatedVideos,
  activeJobs,
  selectedVideoAssetId,
  onRefetch,
  onCreatedAppendedVideo,
}: DeliveryStudioEndScreensStageProps) => {
  const endScreenPresets = useMemo(
    () => presets.filter((p) => p.kind === 'END_SCREEN'),
    [presets],
  );
  const defaultClientPreset = useMemo(() => {
    const clientMatch = companyId
      ? endScreenPresets.find((p) => p.companyId === companyId && p.isDefault) ??
        endScreenPresets.find((p) => p.companyId === companyId)
      : null;
    return clientMatch ?? endScreenPresets[0] ?? null;
  }, [companyId, endScreenPresets]);

  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    defaultClientPreset?.id ?? '',
  );
  const [masterPrompt, setMasterPrompt] = useState<string>(
    defaultClientPreset?.masterPrompt ?? '',
  );
  const [brandName, setBrandName] = useState<string>(companyName || '');
  const [headline, setHeadline] = useState<string>('Shop the New Drop');
  const [subheadline, setSubheadline] = useState<string>(
    'Limited seasonal release — ships worldwide',
  );
  const [offerText, setOfferText] = useState<string>('FREE SHIPPING TODAY');
  const [ctaText, setCtaText] = useState<string>('Shop Now');
  const [customNotes, setCustomNotes] = useState<string>('');
  const [imageModelKey, setImageModelKey] = useState<string>(
    defaultImageModel || imageModels[0]?.key || 'nano-banana-pro',
  );
  const [aspectRatio, setAspectRatio] = useState<string>('9:16');
  const [referenceImageDataUrl, setReferenceImageDataUrl] = useState<
    string | null
  >(null);
  const [referenceFileName, setReferenceFileName] = useState<string | null>(
    null,
  );

  // Per-card animation drawer state
  const [animatingAssetId, setAnimatingAssetId] = useState<string | null>(null);
  const [animModelKey, setAnimModelKey] = useState<string>(
    defaultVideoModel || videoModels[0]?.key || 'seedance-2.5',
  );
  const [animDurationSec, setAnimDurationSec] = useState<number>(4);
  const [animPrompt, setAnimPrompt] = useState<string>(
    'Smooth luxury outro motion graphics: gentle slow zoom-in on the background, subtle light sheen sweeping across the headline and logo, soft pulse on the CTA pill. Keep all typography razor-sharp and completely legible.',
  );

  // Per-card append-to-video state
  const [appendTargetVideoId, setAppendTargetVideoId] = useState<string>(
    selectedVideoAssetId || generatedVideos[0]?.id || '',
  );
  const [staticHoldSec, setStaticHoldSec] = useState<number>(2.5);
  const [appendingAssetId, setAppendingAssetId] = useState<string | null>(null);

  const [statusMessage, setStatusMessage] = useState<{
    tone: 'info' | 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setBrandName(companyName || '');
  }, [companyName]);

  useEffect(() => {
    if (defaultClientPreset) {
      setSelectedPresetId(defaultClientPreset.id);
      setMasterPrompt(defaultClientPreset.masterPrompt);
    }
  }, [defaultClientPreset?.id]);

  useEffect(() => {
    if (selectedVideoAssetId) {
      setAppendTargetVideoId(selectedVideoAssetId);
    } else if (!appendTargetVideoId && generatedVideos[0]?.id) {
      setAppendTargetVideoId(generatedVideos[0].id);
    }
  }, [selectedVideoAssetId, generatedVideos]);

  const [generateEndScreenImage, { loading: generatingImage }] = useMutation(
    GENERATE_DELIVERY_STUDIO_END_SCREEN_IMAGE,
  );
  const [animateEndScreen, { loading: queueingAnimation }] = useMutation(
    ANIMATE_DELIVERY_STUDIO_END_SCREEN,
  );
  const [appendEndScreenToVideo, { loading: stitchingVideo }] = useMutation(
    APPEND_DELIVERY_STUDIO_END_SCREEN_TO_VIDEO,
  );
  const [upsertPreset, { loading: savingDefault }] = useMutation(
    UPSERT_DELIVERY_STUDIO_PRESET,
  );
  const [setAssetApproved] = useMutation(SET_DELIVERY_STUDIO_ASSET_APPROVED);
  const [archiveAsset] = useMutation(ARCHIVE_DELIVERY_STUDIO_ASSET);

  const endScreenJobs = useMemo(
    () =>
      activeJobs.filter(
        (j) =>
          (j.jobKind === 'END_SCREEN_IMAGE' ||
            j.jobKind === 'END_SCREEN_VIDEO') &&
          !['COMPLETED', 'FAILED', 'CANCELLED'].includes(j.status),
      ),
    [activeJobs],
  );

  const handleSaveClientDefaultPrompt = async () => {
    if (!companyId || !masterPrompt.trim()) return;
    setStatusMessage(null);
    try {
      const existingClientDefault = endScreenPresets.find(
        (p) => p.companyId === companyId && p.isDefault,
      );
      await upsertPreset({
        variables: {
          input: {
            ...(existingClientDefault ? { id: existingClientDefault.id } : {}),
            companyId,
            projectId: projectId ?? null,
            kind: 'END_SCREEN',
            name: `${companyName || 'Client'} Default End Screen`,
            description: 'Client default outro / CTA end-screen prompt',
            masterPrompt: masterPrompt.trim(),
            isDefault: true,
          },
        },
      });
      await onRefetch();
      setStatusMessage({
        tone: 'success',
        text: `Saved default End Screen prompt for ${companyName || 'this client'}.`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to save client default.',
      });
    }
  };

  const handleGenerateImage = async () => {
    if (!companyId) {
      setStatusMessage({
        tone: 'error',
        text: 'Select a client first to generate an End Screen.',
      });
      return;
    }
    setStatusMessage(null);
    try {
      await generateEndScreenImage({
        variables: {
          input: {
            companyId,
            projectId: projectId ?? null,
            presetId: selectedPresetId || null,
            referenceImageDataUrl: referenceImageDataUrl || null,
            brandName: brandName.trim() || companyName,
            headline: headline.trim(),
            subheadline: subheadline.trim(),
            offerText: offerText.trim(),
            ctaText: ctaText.trim(),
            customNotes: customNotes.trim(),
            masterPrompt: masterPrompt.trim() || undefined,
            modelKey: imageModelKey,
            routingMode,
            aspectRatio,
            resolution: '2K',
          },
        },
      });
      await onRefetch();
      setStatusMessage({
        tone: 'success',
        text: 'End Screen image generation queued! It will appear on the right once ready.',
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not queue End Screen generation.',
      });
    }
  };

  const handleAnimateImage = async (sourceAsset: StudioAssetDTO) => {
    if (!companyId) return;
    setStatusMessage(null);
    try {
      await animateEndScreen({
        variables: {
          input: {
            companyId,
            projectId: projectId ?? sourceAsset.projectId ?? null,
            sourceImageAssetId: sourceAsset.id,
            animationPrompt: animPrompt.trim(),
            modelKey: animModelKey,
            routingMode,
            durationSec: animDurationSec,
            aspectRatio,
            resolution: '1080p',
            generateAudio: false,
          },
        },
      });
      setAnimatingAssetId(null);
      await onRefetch();
      setStatusMessage({
        tone: 'success',
        text: `Animating "${sourceAsset.title}" into a ${animDurationSec}s outro clip!`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to queue end screen animation.',
      });
    }
  };

  const handleAppendToVideo = async (
    endScreenAsset: StudioAssetDTO,
    isStill: boolean,
  ) => {
    if (!companyId || !appendTargetVideoId) {
      setStatusMessage({
        tone: 'error',
        text: 'Select a target AI Video first to append this end screen.',
      });
      return;
    }
    setStatusMessage(null);
    setAppendingAssetId(endScreenAsset.id);
    try {
      const res = await appendEndScreenToVideo({
        variables: {
          input: {
            companyId,
            projectId: projectId ?? null,
            videoAssetId: appendTargetVideoId,
            endScreenAssetId: endScreenAsset.id,
            ...(isStill ? { holdDurationSec: staticHoldSec } : {}),
          },
        },
      });
      const createdId = (
        res.data as {
          appendDeliveryStudioEndScreenToVideo?: { asset?: { id?: string } };
        }
      )?.appendDeliveryStudioEndScreenToVideo?.asset?.id;
      await onRefetch();
      setStatusMessage({
        tone: 'success',
        text: 'Appended end screen onto your AI video! New final cut is ready in Step 2 & Text Hooks.',
      });
      if (createdId && onCreatedAppendedVideo) {
        onCreatedAppendedVideo(createdId);
      }
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to stitch end screen onto video.',
      });
    } finally {
      setAppendingAssetId(null);
    }
  };

  return (
    <StyledGrid>
      {/* Left Builder Panel */}
      <StyledCard>
        <StyledSectionHeader>
          <div>
            <h3>End Screen Builder</h3>
            <p>
              Generate a branded outro image, animate it right here, then append
              it to any AI video.
            </p>
          </div>
        </StyledSectionHeader>

        {statusMessage && (
          <StyledBanner data-tone={statusMessage.tone}>
            {statusMessage.text}
          </StyledBanner>
        )}

        <StyledField>
          Client Default Prompt Preset
          <select
            value={selectedPresetId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedPresetId(id);
              const found = endScreenPresets.find((p) => p.id === id);
              if (found) setMasterPrompt(found.masterPrompt);
            }}
          >
            {endScreenPresets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.companyId ? `★ ${p.name}` : p.name}
              </option>
            ))}
          </select>
        </StyledField>

        <StyledRow2>
          <StyledField>
            Brand Name
            <input
              type="text"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              placeholder="e.g. Hokuro"
            />
          </StyledField>
          <StyledField>
            CTA Button Text
            <input
              type="text"
              value={ctaText}
              onChange={(e) => setCtaText(e.target.value)}
              placeholder="e.g. Shop Now"
            />
          </StyledField>
        </StyledRow2>

        <StyledField>
          Headline
          <input
            type="text"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            placeholder="e.g. Autumn Drop Live Now"
          />
        </StyledField>

        <StyledRow2>
          <StyledField>
            Subheadline
            <input
              type="text"
              value={subheadline}
              onChange={(e) => setSubheadline(e.target.value)}
              placeholder="Optional supporting copy"
            />
          </StyledField>
          <StyledField>
            Offer / Badge
            <input
              type="text"
              value={offerText}
              onChange={(e) => setOfferText(e.target.value)}
              placeholder="e.g. 20% OFF TODAY"
            />
          </StyledField>
        </StyledRow2>

        <StyledField>
          Optional Reference Image (Logo / Brand Layout)
          <StyledButtonRow>
            <StyledFileLabel>
              {referenceFileName ? `Ref: ${referenceFileName}` : '+ Attach reference image'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    const url = await fileToDataUrl(file);
                    setReferenceImageDataUrl(url);
                    setReferenceFileName(file.name);
                  } catch {
                    setStatusMessage({
                      tone: 'error',
                      text: 'Failed to read selected image file.',
                    });
                  }
                }}
              />
            </StyledFileLabel>
            {referenceImageDataUrl && (
              <>
                <img
                  src={referenceImageDataUrl}
                  alt="End screen reference"
                  style={{
                    borderRadius: 6,
                    height: 36,
                    objectFit: 'cover',
                    width: 36,
                  }}
                />
                <StyledGhostButton
                  type="button"
                  onClick={() => {
                    setReferenceImageDataUrl(null);
                    setReferenceFileName(null);
                  }}
                >
                  Clear
                </StyledGhostButton>
              </>
            )}
          </StyledButtonRow>
        </StyledField>

        <StyledField>
          Master Prompt Template (per-client editable)
          <textarea
            value={masterPrompt}
            onChange={(e) => setMasterPrompt(e.target.value)}
            placeholder="Prompt template with {{brand_name}}, {{headline}}, {{subheadline}}, {{offer_text}}, {{cta_text}}..."
          />
        </StyledField>

        <StyledField>
          Extra Visual Notes (optional)
          <input
            type="text"
            value={customNotes}
            onChange={(e) => setCustomNotes(e.target.value)}
            placeholder="e.g. Dark matte obsidian gradient with crisp white serif typography"
          />
        </StyledField>

        <StyledRow2>
          <StyledField>
            Image Model
            <select
              value={imageModelKey}
              onChange={(e) => setImageModelKey(e.target.value)}
            >
              {imageModels.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </StyledField>
          <StyledField>
            Aspect Ratio
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value)}
            >
              <option value="9:16">9:16 Vertical (Reels/TikTok)</option>
              <option value="4:5">4:5 Feed Portrait</option>
              <option value="1:1">1:1 Square</option>
              <option value="16:9">16:9 Landscape</option>
            </select>
          </StyledField>
        </StyledRow2>

        <StyledButtonRow>
          <StyledPrimaryButton
            type="button"
            disabled={generatingImage || !companyId}
            onClick={() => void handleGenerateImage()}
          >
            {generatingImage ? 'Queueing…' : 'Generate End Screen Image'}
          </StyledPrimaryButton>
          <StyledGhostButton
            type="button"
            disabled={savingDefault || !companyId || !masterPrompt.trim()}
            onClick={() => void handleSaveClientDefaultPrompt()}
          >
            {savingDefault ? 'Saving…' : 'Save as Client Default'}
          </StyledGhostButton>
        </StyledButtonRow>
      </StyledCard>

      {/* Right Gallery: End Screen Images + Animated Clips + 1-Click Append */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Target Video Selector for 1-Click Append */}
        <StyledCard>
          <StyledSectionHeader>
            <div>
              <h3>Append End Screen to Final Video</h3>
              <p>
                Pick which generated AI video to stitch an End Screen (static
                image or animated clip) onto.
              </p>
            </div>
            <StyledBadge data-tone="blue">
              {generatedVideos.length} AI video
              {generatedVideos.length === 1 ? '' : 's'} available
            </StyledBadge>
          </StyledSectionHeader>

          <StyledRow2>
            <StyledField>
              Target AI Video
              <select
                value={appendTargetVideoId}
                onChange={(e) => setAppendTargetVideoId(e.target.value)}
              >
                <option value="">Select target video…</option>
                {generatedVideos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title}
                    {v.mediaMeta?.durationSec
                      ? ` (${v.mediaMeta.durationSec.toFixed(1)}s)`
                      : ''}
                  </option>
                ))}
              </select>
            </StyledField>
            <StyledField>
              Static Image Hold Duration ({staticHoldSec.toFixed(1)}s)
              <input
                type="range"
                min={1}
                max={6}
                step={0.5}
                value={staticHoldSec}
                onChange={(e) => setStaticHoldSec(Number(e.target.value))}
              />
            </StyledField>
          </StyledRow2>

          {endScreenJobs.length > 0 && (
            <StyledBanner>
              Rendering {endScreenJobs.length} end screen job
              {endScreenJobs.length === 1 ? '' : 's'}…{' '}
              {endScreenJobs
                .map((j) => `${j.title} (${j.progress}%)`)
                .join(' · ')}
            </StyledBanner>
          )}
        </StyledCard>

        {/* Animated End Screen Video Clips */}
        {endScreenVideos.length > 0 && (
          <StyledCard>
            <StyledSectionHeader>
              <div>
                <h3>Animated End Screen Clips ({endScreenVideos.length})</h3>
                <p>Ready-to-append motion graphic outro videos.</p>
              </div>
            </StyledSectionHeader>
            <StyledAssetGrid>
              {endScreenVideos.map((clip) => (
                <StyledAssetCard key={clip.id}>
                  <StyledMediaStage>
                    <video
                      src={studioMediaUrl(clip.mediaPath)}
                      poster={studioMediaUrl(clip.thumbnailPath) || undefined}
                      controls
                      playsInline
                    />
                  </StyledMediaStage>
                  <StyledAssetBody>
                    <StyledAssetTitle>
                      <strong title={clip.title}>{clip.title}</strong>
                      {clip.approved && (
                        <StyledBadge data-tone="green">Approved</StyledBadge>
                      )}
                    </StyledAssetTitle>
                    <StyledButtonRow>
                      <StyledPrimaryButton
                        type="button"
                        disabled={
                          !appendTargetVideoId ||
                          stitchingVideo ||
                          appendingAssetId === clip.id
                        }
                        onClick={() => void handleAppendToVideo(clip, false)}
                      >
                        {appendingAssetId === clip.id
                          ? 'Stitching…'
                          : 'Append Clip to Video'}
                      </StyledPrimaryButton>
                      <StyledGhostButton
                        type="button"
                        onClick={async () => {
                          await setAssetApproved({
                            variables: {
                              assetId: clip.id,
                              approved: !clip.approved,
                            },
                          });
                          await onRefetch();
                        }}
                      >
                        {clip.approved ? 'Unapprove' : 'Approve'}
                      </StyledGhostButton>
                      <StyledGhostButton
                        type="button"
                        onClick={async () => {
                          await archiveAsset({
                            variables: { assetId: clip.id },
                          });
                          await onRefetch();
                        }}
                      >
                        Delete
                      </StyledGhostButton>
                    </StyledButtonRow>
                  </StyledAssetBody>
                </StyledAssetCard>
              ))}
            </StyledAssetGrid>
          </StyledCard>
        )}

        {/* End Screen Images (Use Static OR Animate right here!) */}
        <StyledCard>
          <StyledSectionHeader>
            <div>
              <h3>End Screen Images ({endScreenImages.length})</h3>
              <p>
                Use directly as a static outro card OR animate into a video clip
                right in place.
              </p>
            </div>
          </StyledSectionHeader>

          {endScreenImages.length === 0 ? (
            <StyledBanner>
              No End Screen images generated for this client yet. Fill in the
              headline &amp; CTA on the left and click{' '}
              <strong>Generate End Screen Image</strong>.
            </StyledBanner>
          ) : (
            <StyledAssetGrid>
              {endScreenImages.map((img) => {
                const isAnimOpen = animatingAssetId === img.id;
                return (
                  <StyledAssetCard key={img.id}>
                    <StyledMediaStage>
                      <img
                        src={studioMediaUrl(img.mediaPath)}
                        alt={img.title}
                      />
                    </StyledMediaStage>
                    <StyledAssetBody>
                      <StyledAssetTitle>
                        <strong title={img.title}>{img.title}</strong>
                        {img.approved && (
                          <StyledBadge data-tone="green">Approved</StyledBadge>
                        )}
                      </StyledAssetTitle>

                      <StyledButtonRow>
                        <StyledPrimaryButton
                          type="button"
                          onClick={() =>
                            setAnimatingAssetId(isAnimOpen ? null : img.id)
                          }
                        >
                          {isAnimOpen ? 'Hide Animate' : 'Animate to Video'}
                        </StyledPrimaryButton>
                        <StyledGhostButton
                          type="button"
                          disabled={
                            !appendTargetVideoId ||
                            stitchingVideo ||
                            appendingAssetId === img.id
                          }
                          onClick={() => void handleAppendToVideo(img, true)}
                        >
                          {appendingAssetId === img.id
                            ? 'Stitching…'
                            : `Append Static (${staticHoldSec}s)`}
                        </StyledGhostButton>
                      </StyledButtonRow>

                      {isAnimOpen && (
                        <StyledInlineDrawer>
                          <StyledField>
                            Animation Motion Prompt
                            <textarea
                              value={animPrompt}
                              onChange={(e) => setAnimPrompt(e.target.value)}
                              style={{ minHeight: 58 }}
                            />
                          </StyledField>
                          <StyledRow2>
                            <StyledField>
                              Video Model
                              <select
                                value={animModelKey}
                                onChange={(e) =>
                                  setAnimModelKey(e.target.value)
                                }
                              >
                                {videoModels.map((m) => (
                                  <option key={m.key} value={m.key}>
                                    {m.label}
                                  </option>
                                ))}
                              </select>
                            </StyledField>
                            <StyledField>
                              Duration
                              <select
                                value={animDurationSec}
                                onChange={(e) =>
                                  setAnimDurationSec(Number(e.target.value))
                                }
                              >
                                <option value={3}>3 sec</option>
                                <option value={4}>4 sec</option>
                                <option value={5}>5 sec</option>
                                <option value={6}>6 sec</option>
                              </select>
                            </StyledField>
                          </StyledRow2>
                          <StyledPrimaryButton
                            type="button"
                            disabled={queueingAnimation}
                            onClick={() => void handleAnimateImage(img)}
                          >
                            {queueingAnimation
                              ? 'Queueing Animation…'
                              : 'Render Animated Outro Clip'}
                          </StyledPrimaryButton>
                        </StyledInlineDrawer>
                      )}

                      <StyledButtonRow>
                        <StyledGhostButton
                          type="button"
                          onClick={async () => {
                            await setAssetApproved({
                              variables: {
                                assetId: img.id,
                                approved: !img.approved,
                              },
                            });
                            await onRefetch();
                          }}
                        >
                          {img.approved ? 'Unapprove' : 'Approve'}
                        </StyledGhostButton>
                        <StyledGhostButton
                          type="button"
                          onClick={async () => {
                            await archiveAsset({
                              variables: { assetId: img.id },
                            });
                            await onRefetch();
                          }}
                        >
                          Delete
                        </StyledGhostButton>
                      </StyledButtonRow>
                    </StyledAssetBody>
                  </StyledAssetCard>
                );
              })}
            </StyledAssetGrid>
          )}
        </StyledCard>
      </div>
    </StyledGrid>
  );
};
