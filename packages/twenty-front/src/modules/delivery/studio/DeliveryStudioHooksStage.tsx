/* oxlint-disable twenty/no-hardcoded-colors */
import { useMutation, useQuery } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { useStore } from 'jotai';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import {
  ARCHIVE_DELIVERY_STUDIO_ASSET,
  GET_DELIVERY_STUDIO_CLIENT_DRIVE_FOLDERS,
  GET_DELIVERY_STUDIO_HOOK_PROJECT,
  RENDER_DELIVERY_STUDIO_VIDEO_HOOKS,
  SAVE_DELIVERY_STUDIO_HOOK_DEFAULT,
  SAVE_DELIVERY_STUDIO_VIDEO_TO_DRIVE,
  SUGGEST_DELIVERY_STUDIO_VIDEO_HOOKS,
  UPSERT_DELIVERY_STUDIO_PRESET,
} from '@/delivery/studio/delivery-studio.graphql';
import {
  DEFAULT_TEXT_HOOK_MASTER_PROMPT,
  type StudioAssetDTO,
  type StudioDriveFoldersResponseDTO,
  type StudioHookDefaultSettingDTO,
  type StudioHookProjectDTO,
  type StudioPresetDTO,
  studioMediaUrl,
} from '@/delivery/studio/delivery-studio.types';
import { type HookStyleConfig } from '@/delivery/deliverables/delivery-deliverables.types';
import { renderHookOverlayToPngBlob } from '@/delivery/deliverables/renderHookOverlayCanvas';
import { DeliveryStudioFontPicker } from '@/delivery/studio/DeliveryStudioFontPicker';
import { DeliveryStudioVideoEditorModal } from '@/delivery/studio/DeliveryStudioVideoEditorModal';
import { uploadStudioMultipart } from '@/delivery/studio/studio-upload';

const StyledStageWrapper = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
`;

const StyledSourceBar = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: space-between;
  padding: 12px 16px;
`;

const StyledSourceSelect = styled.select`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  flex: 1;
  font-size: 13px;
  max-width: 440px;
  min-width: 220px;
  padding: 7px 10px;
`;

const StyledUploadLabel = styled.label<{ disabled?: boolean }>`
  align-items: center;
  background: ${themeCssVariables.font.color.primary};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.inverted};
  cursor: ${({ disabled }) => (disabled ? 'not-allowed' : 'pointer')};
  display: inline-flex;
  font-size: 12px;
  font-weight: 600;
  gap: 6px;
  opacity: ${({ disabled }) => (disabled ? 0.5 : 1)};
  padding: 7px 13px;

  &:hover {
    opacity: ${({ disabled }) => (disabled ? 0.5 : 0.9)};
  }

  input {
    display: none;
  }
`;

const StyledStageGrid = styled.div`
  align-items: start;
  display: grid;
  gap: 20px;
  grid-template-columns: minmax(270px, 340px) minmax(0, 1fr);

  @media (min-width: 961px) {
    align-items: stretch;
    height: calc(100vh - 205px);
    min-height: 540px;
    overflow: hidden;
  }

  @media (max-width: 960px) {
    grid-template-columns: 1fr;
  }
`;

const StyledPreviewColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  position: sticky;
  top: 12px;

  @media (min-width: 961px) {
    height: 100%;
    justify-content: flex-start;
    overflow: hidden;
    position: static;
  }
`;

const StyledVideoFrame = styled.div`
  aspect-ratio: 9 / 16;
  background: #0b0c10;
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 14px;
  margin: 0 auto;
  max-height: calc(100vh - 265px);
  max-width: 100%;
  overflow: hidden;
  position: relative;
  user-select: none;
  width: 100%;

  @media (min-width: 961px) {
    height: min(100%, calc(100vh - 265px));
    width: auto;
  }

  video {
    display: block;
    height: 100%;
    object-fit: cover;
    width: 100%;
  }
`;

const StyledOverlayAnchor = styled.div`
  left: 0;
  pointer-events: none;
  position: absolute;
  transform: translate(-50%, -50%);
  transition: opacity 120ms ease;
  z-index: 4;
`;

const StyledPreviewCaption = styled.div`
  align-items: center;
  color: ${themeCssVariables.font.color.tertiary};
  display: flex;
  font-size: 11px;
  justify-content: space-between;
  padding: 0 2px;
`;

const StyledRightColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;

  @media (min-width: 961px) {
    height: 100%;
    overflow-y: auto;
    padding-bottom: 16px;
    padding-right: 6px;
  }
`;

const StyledPanel = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
`;

const StyledPanelHeader = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: space-between;

  h4 {
    color: ${themeCssVariables.font.color.primary};
    font-size: 14px;
    font-weight: 600;
    margin: 0;
  }

  span {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 12px;
  }
`;

const StyledSubtleButton = styled.button`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: inline-flex;
  font-size: 12px;
  font-weight: 500;
  gap: 6px;
  padding: 6px 11px;

  &:hover:not(:disabled) {
    border-color: ${themeCssVariables.font.color.primary};
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
`;

const StyledPrimaryButton = styled.button`
  align-items: center;
  background: ${themeCssVariables.font.color.primary};
  border: none;
  border-radius: 10px;
  color: ${themeCssVariables.font.color.inverted};
  cursor: pointer;
  display: inline-flex;
  font-size: 13px;
  font-weight: 600;
  gap: 8px;
  justify-content: center;
  padding: 11px 18px;
  width: 100%;

  &:hover:not(:disabled) {
    opacity: 0.92;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
`;

const StyledHookList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const StyledHookRow = styled.div`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 9px;
  cursor: pointer;
  display: flex;
  gap: 10px;
  padding: 9px 11px;
  transition: border-color 120ms ease;

  &[data-selected='true'] {
    background: ${themeCssVariables.color.transparent.blue2};
    border-color: ${themeCssVariables.color.blue};
  }

  &[data-previewing='true'] {
    box-shadow: 0 0 0 1px ${themeCssVariables.font.color.primary};
  }

  input[type='checkbox'] {
    cursor: pointer;
    flex-shrink: 0;
    height: 15px;
    width: 15px;
  }

  input[type='text'] {
    background: transparent;
    border: none;
    color: ${themeCssVariables.font.color.primary};
    flex: 1;
    font-family: inherit;
    font-size: 13px;
    min-width: 0;
    outline: none;
  }
`;

const StyledAnglePill = styled.span`
  background: ${themeCssVariables.background.tertiary};
  border-radius: 999px;
  color: ${themeCssVariables.font.color.secondary};
  flex-shrink: 0;
  font-size: 10px;
  font-weight: 500;
  padding: 2px 7px;
`;

const StyledAddHookForm = styled.form`
  display: flex;
  gap: 8px;

  input {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 8px;
    color: ${themeCssVariables.font.color.primary};
    flex: 1;
    font-size: 12px;
    padding: 8px 10px;
  }
`;

const StyledToggleHeader = styled.button`
  align-items: center;
  background: transparent;
  border: none;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: flex;
  font-size: 13px;
  font-weight: 600;
  justify-content: space-between;
  padding: 0;
  width: 100%;

  small {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 11px;
    font-weight: 400;
  }
`;

const StyledStyleGrid = styled.div`
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
`;

const StyledMiniField = styled.label`
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-direction: column;
  font-size: 11px;
  font-weight: 500;
  gap: 4px;

  input,
  select {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 6px;
    color: ${themeCssVariables.font.color.primary};
    font-size: 12px;
    padding: 6px 8px;
  }
`;

const StyledPresetRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`;

const StyledPresetChip = styled.button`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 999px;
  color: ${themeCssVariables.font.color.secondary};
  cursor: pointer;
  font-size: 11px;
  font-weight: 500;
  padding: 4px 10px;

  &[data-active='true'] {
    background: ${themeCssVariables.font.color.primary};
    border-color: ${themeCssVariables.font.color.primary};
    color: ${themeCssVariables.font.color.inverted};
  }
`;

const StyledDriveRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;

  select,
  input {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 8px;
    color: ${themeCssVariables.font.color.primary};
    flex: 1;
    font-size: 12px;
    min-width: 160px;
    padding: 7px 10px;
  }
`;

const StyledStatusBanner = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 10px;
  color: ${themeCssVariables.font.color.primary};
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;

  a {
    color: ${themeCssVariables.color.blue};
    font-size: 12px;
    font-weight: 500;
    text-decoration: none;
  }
`;

const StyledErrorText = styled.div`
  color: ${themeCssVariables.color.red};
  font-size: 12px;
`;

const StyledSuccessText = styled.div`
  color: ${themeCssVariables.color.green};
  font-size: 12px;
  font-weight: 500;
`;

const StyledEmptyCard = styled.div`
  background: ${themeCssVariables.background.secondary};
  border: 1px dashed ${themeCssVariables.border.color.medium};
  border-radius: 12px;
  color: ${themeCssVariables.font.color.secondary};
  font-size: 13px;
  padding: 40px 20px;
  text-align: center;
`;

type HookDraftItem = {
  id: string;
  hookText: string;
  angleTag: string;
  rationale: string;
  selected: boolean;
};

type OverlayVisualStyle = {
  presetKey: 'TIKTOK_PILL' | 'IG_SHADOW' | 'AD_BOX' | 'EDITORIAL' | 'BRAND_KIT';
  fontFamily: string;
  fontSizePct: number;
  fontWeight: number;
  lineHeight: number;
  textAlign: 'left' | 'center' | 'right';
  uppercase: boolean;
  textColor: string;
  backgroundColor: string;
  backgroundOpacity: number;
  xPct: number;
  yPct: number;
  maxWidthPct: number;
  backgroundRadiusPx: number;
  paddingXPx: number;
  paddingYPx: number;
  strokeWidthPx: number;
  strokeColor: string;
  shadowEnabled: boolean;
};

const STYLE_PRESET_MAP: Record<
  OverlayVisualStyle['presetKey'],
  { label: string; style: Partial<OverlayVisualStyle> }
> = {
  TIKTOK_PILL: {
    label: 'TikTok Pill',
    style: {
      textColor: '#111111',
      backgroundColor: '#FFFFFF',
      backgroundOpacity: 0.96,
      backgroundRadiusPx: 14,
      strokeWidthPx: 0,
      shadowEnabled: false,
      uppercase: false,
      fontWeight: 700,
    },
  },
  IG_SHADOW: {
    label: 'Clean Shadow',
    style: {
      textColor: '#FFFFFF',
      backgroundColor: '#000000',
      backgroundOpacity: 0,
      backgroundRadiusPx: 0,
      strokeWidthPx: 0,
      shadowEnabled: true,
      uppercase: false,
      fontWeight: 700,
    },
  },
  AD_BOX: {
    label: 'Bold Ad Box',
    style: {
      textColor: '#FFFFFF',
      backgroundColor: '#111111',
      backgroundOpacity: 0.72,
      backgroundRadiusPx: 12,
      strokeWidthPx: 0,
      shadowEnabled: false,
      uppercase: false,
      fontWeight: 800,
    },
  },
  EDITORIAL: {
    label: 'Editorial Outline',
    style: {
      textColor: '#FFFFFF',
      backgroundColor: '#000000',
      backgroundOpacity: 0,
      backgroundRadiusPx: 0,
      strokeWidthPx: 3,
      strokeColor: '#000000',
      shadowEnabled: true,
      uppercase: true,
      fontWeight: 800,
    },
  },
  BRAND_KIT: {
    label: 'Brand Kit',
    style: {
      textColor: '#111111',
      backgroundColor: '#F6E05E',
      backgroundOpacity: 0.94,
      backgroundRadiusPx: 14,
      strokeWidthPx: 0,
      shadowEnabled: false,
      uppercase: false,
      fontWeight: 800,
    },
  },
};

const DEFAULT_VISUAL_STYLE: OverlayVisualStyle = {
  presetKey: 'TIKTOK_PILL',
  fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
  fontSizePct: 4.4,
  fontWeight: 700,
  lineHeight: 1.24,
  textAlign: 'center',
  uppercase: false,
  textColor: '#111111',
  backgroundColor: '#FFFFFF',
  backgroundOpacity: 0.96,
  xPct: 50,
  yPct: 24,
  maxWidthPct: 82,
  backgroundRadiusPx: 14,
  paddingXPx: 24,
  paddingYPx: 14,
  strokeWidthPx: 0,
  strokeColor: '#000000',
  shadowEnabled: false,
};

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not encode overlay PNG.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read overlay PNG blob.'));
    reader.readAsDataURL(blob);
  });

const hexToRgba = (hex: string, alpha: number): string => {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
};

const probeBrowserVideoMeta = (
  file: File,
): Promise<{ durationSec?: number; width?: number; height?: number }> =>
  new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    const done = (meta: {
      durationSec?: number;
      width?: number;
      height?: number;
    }) => {
      URL.revokeObjectURL(objectUrl);
      resolve(meta);
    };
    const timeout = window.setTimeout(() => done({}), 4000);
    video.onloadedmetadata = () => {
      window.clearTimeout(timeout);
      done({
        durationSec:
          Number.isFinite(video.duration) && video.duration > 0
            ? Math.round(video.duration * 100) / 100
            : undefined,
        width: video.videoWidth > 0 ? video.videoWidth : undefined,
        height: video.videoHeight > 0 ? video.videoHeight : undefined,
      });
    };
    video.onerror = () => {
      window.clearTimeout(timeout);
      done({});
    };
    video.src = objectUrl;
  });

const StyledPromptDrawer = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 9px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 11px;
`;

const StyledPromptField = styled.label`
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-direction: column;
  font-size: 11px;
  font-weight: 600;
  gap: 4px;

  select,
  input,
  textarea {
    background: ${themeCssVariables.background.secondary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 7px;
    color: ${themeCssVariables.font.color.primary};
    font-family: inherit;
    font-size: 12px;
    font-weight: 400;
    padding: 6px 8px;
  }

  textarea {
    line-height: 1.4;
    min-height: 70px;
    resize: vertical;
  }
`;

const StyledPromptActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: space-between;
`;

const StyledHeaderActions = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`;

const StyledDriveSummaryBox = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.secondary};
  display: flex;
  flex-direction: column;
  font-size: 11px;
  gap: 4px;
  padding: 8px 10px;

  strong {
    color: ${themeCssVariables.font.color.primary};
  }

  a {
    color: ${themeCssVariables.color.blue};
    font-weight: 600;
    text-decoration: none;
  }

  a:hover {
    text-decoration: underline;
  }
`;

const StyledDriveSummaryRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: space-between;
`;

const StyledDriveSearchInput = styled.input`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 7px;
  color: ${themeCssVariables.font.color.primary};
  font-size: 12px;
  padding: 6px 9px;
  width: 100%;
`;

const StyledSavingPathLine = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px dashed ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.secondary};
  font-size: 11px;
  line-height: 1.45;
  padding: 7px 10px;

  strong {
    color: ${themeCssVariables.font.color.primary};
  }
`;

const StyledDriveSectionLabel = styled.div`
  align-items: center;
  color: ${themeCssVariables.font.color.tertiary};
  display: flex;
  font-size: 10px;
  font-weight: 700;
  justify-content: space-between;
  letter-spacing: 0.04em;
  text-transform: uppercase;
`;

const StyledDrivePillWrap = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  max-height: 120px;
  overflow-y: auto;
  padding: 2px 0;
`;

const StyledDriveEntryPill = styled.button<{
  $active?: boolean;
  $kind?: 'folder' | 'file' | 'new';
}>`
  align-items: center;
  background: ${({ $active, $kind }) =>
    $active
      ? themeCssVariables.background.transparent.blue
      : $kind === 'new'
        ? themeCssVariables.color.transparent.green3
        : themeCssVariables.background.primary};
  border: 1px solid
    ${({ $active, $kind }) =>
      $active
        ? themeCssVariables.color.blue
        : $kind === 'new'
          ? themeCssVariables.color.green8
          : themeCssVariables.border.color.medium};
  border-radius: 999px;
  color: ${({ $active, $kind }) =>
    $active
      ? themeCssVariables.color.blue
      : $kind === 'new'
        ? themeCssVariables.color.green11
        : themeCssVariables.font.color.primary};
  cursor: ${({ $kind }) => ($kind === 'file' ? 'default' : 'pointer')};
  display: inline-flex;
  font-size: 11px;
  font-weight: ${({ $active, $kind }) =>
    $active || $kind === 'new' ? 600 : 500};
  gap: 4px;
  max-width: 180px;
  overflow: hidden;
  padding: 3px 9px;
  text-overflow: ellipsis;
  white-space: nowrap;

  &:hover {
    border-color: ${({ $kind }) =>
      $kind === 'file'
        ? themeCssVariables.border.color.medium
        : themeCssVariables.color.blue};
  }
`;

const StyledSmartNameRow = styled.div`
  align-items: center;
  display: flex;
  gap: 8px;

  label {
    color: ${themeCssVariables.font.color.secondary};
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }

  input {
    background: ${themeCssVariables.background.primary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 7px;
    color: ${themeCssVariables.font.color.primary};
    flex: 1;
    font-size: 12px;
    font-weight: 600;
    padding: 6px 9px;
  }
`;

const StyledIncludeOriginalToggle = styled.label`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: flex;
  font-size: 12px;
  font-weight: 500;
  gap: 8px;
  padding: 8px 10px;
  user-select: none;

  input[type='checkbox'] {
    accent-color: ${themeCssVariables.color.blue};
    cursor: pointer;
    height: 15px;
    margin: 0;
    width: 15px;
  }

  small {
    color: ${themeCssVariables.font.color.tertiary};
    display: block;
    font-size: 10px;
    font-weight: 400;
  }
`;

const StyledHookMiniBtn = styled.button<{ $danger?: boolean }>`
  align-items: center;
  background: transparent;
  border: 1px solid ${themeCssVariables.border.color.light};
  border-radius: 5px;
  color: ${({ $danger }) =>
    $danger
      ? themeCssVariables.color.red11
      : themeCssVariables.font.color.tertiary};
  cursor: pointer;
  display: inline-flex;
  flex-shrink: 0;
  font-size: 11px;
  height: 22px;
  justify-content: center;
  padding: 0 5px;

  &:hover:not(:disabled) {
    background: ${({ $danger }) =>
      $danger
        ? themeCssVariables.color.transparent.red3
        : themeCssVariables.background.tertiary};
    color: ${({ $danger }) =>
      $danger
        ? themeCssVariables.color.red11
        : themeCssVariables.font.color.primary};
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.35;
  }
`;

const StyledDriveRootRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`;

const StyledDriveRootPill = styled.button<{ $active?: boolean }>`
  align-items: center;
  background: ${({ $active }) =>
    $active
      ? themeCssVariables.background.transparent.blue
      : themeCssVariables.background.primary};
  border: 1px solid
    ${({ $active }) =>
      $active
        ? themeCssVariables.color.blue
        : themeCssVariables.border.color.medium};
  border-radius: 999px;
  color: ${({ $active }) =>
    $active
      ? themeCssVariables.color.blue
      : themeCssVariables.font.color.secondary};
  cursor: pointer;
  display: inline-flex;
  font-size: 11px;
  font-weight: 600;
  gap: 4px;
  padding: 4px 10px;

  &:hover {
    border-color: ${themeCssVariables.color.blue};
    color: ${themeCssVariables.font.color.primary};
  }
`;

type DeliveryStudioHooksStageProps = {
  companyId: string | null;
  clientName?: string | null;
  projectId?: string | null;
  selectedVideo: StudioAssetDTO | null;
  videos?: StudioAssetDTO[];
  onSelectVideo?: (video: StudioAssetDTO | null) => void;
  hookPresets: StudioPresetDTO[];
  hookDefault: StudioHookDefaultSettingDTO | null;
  hasClientHookDefault: boolean;
  onRefreshWorkspace: () => Promise<void> | void;
};

export const DeliveryStudioHooksStage = ({
  companyId,
  clientName,
  projectId,
  selectedVideo,
  videos = [],
  onSelectVideo,
  hookPresets,
  hookDefault,
  hasClientHookDefault,
  onRefreshWorkspace,
}: DeliveryStudioHooksStageProps) => {
  const store = useStore();
  const [hooks, setHooks] = useState<HookDraftItem[]>([]);
  const [previewHookId, setPreviewHookId] = useState<string | null>(null);
  const [customHookInput, setCustomHookInput] = useState('');
  const [styleOpen, setStyleOpen] = useState(false);
  const [draggingOverlay, setDraggingOverlay] = useState(false);

  // Editable AI Text-Hook Master Prompt & Brand Examples
  const sortedHookPresets = useMemo(() => {
    return [...hookPresets].sort((a, b) => {
      const aBrand = a.companyId && a.companyId === companyId ? 1 : 0;
      const bBrand = b.companyId && b.companyId === companyId ? 1 : 0;
      if (aBrand !== bBrand) return bBrand - aBrand;
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [companyId, hookPresets]);

  const brandHookPreset = useMemo(
    () =>
      sortedHookPresets.find((p) => p.companyId && p.companyId === companyId) ??
      null,
    [companyId, sortedHookPresets],
  );

  const [promptOpen, setPromptOpen] = useState(false);
  const [selectedHookPresetId, setSelectedHookPresetId] = useState<string>('');
  const [hookMasterPrompt, setHookMasterPrompt] = useState(
    DEFAULT_TEXT_HOOK_MASTER_PROMPT,
  );
  const [hookExamplesText, setHookExamplesText] = useState('');
  const [hookCustomDirection, setHookCustomDirection] = useState('');
  const [busySavePrompt, setBusySavePrompt] = useState(false);

  useEffect(() => {
    const initial = brandHookPreset ?? sortedHookPresets[0] ?? null;
    setSelectedHookPresetId(initial?.id ?? '');
    setHookMasterPrompt(
      initial?.masterPrompt?.trim() || DEFAULT_TEXT_HOOK_MASTER_PROMPT,
    );
    setHookExamplesText(
      (initial?.examplesJson ?? []).filter(Boolean).join('\n'),
    );
  }, [brandHookPreset, companyId, sortedHookPresets]);

  const [visualStyle, setVisualStyle] =
    useState<OverlayVisualStyle>(DEFAULT_VISUAL_STYLE);
  const [startSec, setStartSec] = useState(0);
  const [durationSec, setDurationSec] = useState(3.5);
  const [currentVideoTime, setCurrentVideoTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Drive folder selection + smart auto-numbering + live search
  const [selectedRootFolderId, setSelectedRootFolderId] = useState('');
  const [selectedMonthFolderId, setSelectedMonthFolderId] = useState('');
  const [driveMode, setDriveMode] = useState<'AUTO' | 'EXISTING' | 'CUSTOM'>(
    'AUTO',
  );
  const [selectedDriveFolderId, setSelectedDriveFolderId] = useState('');
  const [selectedDriveFolderName, setSelectedDriveFolderName] = useState('');
  const [customSubfolderName, setCustomSubfolderName] = useState('');
  const [smartNameInput, setSmartNameInput] = useState('');
  const [smartNameTouched, setSmartNameTouched] = useState(false);
  const [includeOriginalInVariationFolder, setIncludeOriginalInVariationFolder] =
    useState(false);
  const [driveSearchInput, setDriveSearchInput] = useState('');
  const [debouncedDriveSearch, setDebouncedDriveSearch] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedDriveSearch(driveSearchInput.trim());
    }, 240);
    return () => window.clearTimeout(timer);
  }, [driveSearchInput]);

  useEffect(() => {
    setSelectedRootFolderId('');
    setSelectedMonthFolderId('');
    setDriveMode('AUTO');
    setSelectedDriveFolderId('');
    setSelectedDriveFolderName('');
    setCustomSubfolderName('');
    setSmartNameInput('');
    setSmartNameTouched(false);
    setDriveSearchInput('');
    setDebouncedDriveSearch('');
  }, [companyId]);

  const [busySuggest, setBusySuggest] = useState(false);
  const [busySave, setBusySave] = useState(false);
  const [busySaveDefault, setBusySaveDefault] = useState(false);
  const [uploadingVideos, setUploadingVideos] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState<string | null>(
    null,
  );
  const [editorOpen, setEditorOpen] = useState(false);
  const [confirmDeleteVideoId, setConfirmDeleteVideoId] = useState<
    string | null
  >(null);
  const [deletingVideo, setDeletingVideo] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Apply client/workspace default style when switching clients
  useEffect(() => {
    if (!hookDefault) return;
    const cfg = hookDefault.styleConfig ?? {};
    setVisualStyle((prev) => ({
      ...prev,
      fontFamily:
        typeof cfg.fontFamily === 'string' && cfg.fontFamily.trim()
          ? cfg.fontFamily
          : prev.fontFamily,
      fontSizePct:
        typeof cfg.fontSizePct === 'number' ? cfg.fontSizePct : prev.fontSizePct,
      textColor:
        typeof cfg.textColor === 'string' ? cfg.textColor : prev.textColor,
      backgroundColor:
        typeof cfg.backgroundColor === 'string'
          ? cfg.backgroundColor
          : prev.backgroundColor,
      backgroundOpacity:
        typeof cfg.backgroundOpacity === 'number'
          ? cfg.backgroundOpacity
          : prev.backgroundOpacity,
      xPct: typeof cfg.xPct === 'number' ? cfg.xPct : prev.xPct,
      yPct: typeof cfg.yPct === 'number' ? cfg.yPct : prev.yPct,
      maxWidthPct:
        typeof cfg.maxWidthPct === 'number' ? cfg.maxWidthPct : prev.maxWidthPct,
      backgroundRadiusPx:
        typeof cfg.backgroundRadiusPx === 'number'
          ? cfg.backgroundRadiusPx
          : typeof cfg.borderRadiusPx === 'number'
            ? cfg.borderRadiusPx
            : prev.backgroundRadiusPx,
      strokeWidthPx:
        typeof cfg.strokeWidthPx === 'number'
          ? cfg.strokeWidthPx
          : prev.strokeWidthPx,
      strokeColor:
        typeof cfg.strokeColor === 'string'
          ? cfg.strokeColor
          : prev.strokeColor,
      fontWeight:
        typeof cfg.fontWeight === 'number' ? cfg.fontWeight : prev.fontWeight,
      lineHeight:
        typeof cfg.lineHeight === 'number' ? cfg.lineHeight : prev.lineHeight,
      textAlign:
        cfg.textAlign === 'left' ||
        cfg.textAlign === 'center' ||
        cfg.textAlign === 'right'
          ? cfg.textAlign
          : prev.textAlign,
      uppercase:
        typeof cfg.uppercase === 'boolean' ? cfg.uppercase : prev.uppercase,
      paddingXPx:
        typeof cfg.paddingXPx === 'number' ? cfg.paddingXPx : prev.paddingXPx,
      paddingYPx:
        typeof cfg.paddingYPx === 'number' ? cfg.paddingYPx : prev.paddingYPx,
      shadowEnabled:
        typeof cfg.shadowEnabled === 'boolean'
          ? cfg.shadowEnabled
          : prev.shadowEnabled,
    }));
    if (typeof hookDefault.startSec === 'number') {
      setStartSec(hookDefault.startSec);
    }
    if (typeof hookDefault.durationSec === 'number') {
      setDurationSec(hookDefault.durationSec);
    }
  }, [hookDefault]);

  const hookProjectQuery = useQuery<{
    deliveryStudioHookProject: StudioHookProjectDTO | null;
  }>(GET_DELIVERY_STUDIO_HOOK_PROJECT, {
    variables: { assetId: selectedVideo?.id ?? '' },
    skip: !selectedVideo?.id,
    fetchPolicy: 'network-only',
  });

  const driveFoldersQuery = useQuery<{
    deliveryStudioClientDriveFolders: StudioDriveFoldersResponseDTO;
  }>(GET_DELIVERY_STUDIO_CLIENT_DRIVE_FOLDERS, {
    variables: {
      companyId: companyId ?? '',
      search: debouncedDriveSearch || null,
      rootFolderId: selectedRootFolderId || null,
      folderId: selectedMonthFolderId || null,
    },
    skip: !companyId,
    fetchPolicy: 'cache-and-network',
  });

  const [suggestHooksMutation] = useMutation<{
    suggestDeliveryStudioVideoHooks: { hookProject: StudioHookProjectDTO };
  }>(SUGGEST_DELIVERY_STUDIO_VIDEO_HOOKS);

  const [renderHooksMutation] = useMutation<{
    renderDeliveryStudioVideoHooks: { hookProject: StudioHookProjectDTO };
  }>(RENDER_DELIVERY_STUDIO_VIDEO_HOOKS);

  const [saveVideoToDriveMutation] = useMutation<{
    saveDeliveryStudioVideoToDrive: {
      deliverableId: string;
      queuedDriveSync: boolean;
    };
  }>(SAVE_DELIVERY_STUDIO_VIDEO_TO_DRIVE);

  const [saveHookDefaultMutation] = useMutation(
    SAVE_DELIVERY_STUDIO_HOOK_DEFAULT,
  );

  const [upsertPresetMutation] = useMutation(UPSERT_DELIVERY_STUDIO_PRESET);

  const [archiveAssetMutation] = useMutation(ARCHIVE_DELIVERY_STUDIO_ASSET);

  const hookProject = hookProjectQuery.data?.deliveryStudioHookProject ?? null;
  const driveInfo = driveFoldersQuery.data?.deliveryStudioClientDriveFolders;
  const driveRootSubfolders = driveInfo?.subfolders ?? driveInfo?.folders ?? [];
  const driveMonthItems = driveInfo?.monthItems ?? [];
  const nextDriveSequence = driveInfo?.nextSequenceNumber ?? 1;
  const activeMonthFolder =
    driveInfo?.selectedFolder ?? driveInfo?.matchedMonthFolder ?? null;

  useEffect(() => {
    if (!smartNameTouched && driveInfo?.nextSequenceNumber) {
      setSmartNameInput(String(driveInfo.nextSequenceNumber));
    }
  }, [
    driveInfo?.nextSequenceNumber,
    driveInfo?.selectedRootFolderId,
    activeMonthFolder?.id,
    smartNameTouched,
  ]);

  // Reset hook list when switching to a different generated video
  useEffect(() => {
    setHooks([]);
    setPreviewHookId(null);
    setConfirmDeleteVideoId(null);
    setError(null);
    setFeedback(null);
  }, [selectedVideo?.id]);

  // Hydrate suggestions from existing hook project for the active video
  useEffect(() => {
    if (!hookProject) {
      return;
    }
    const existingSuggestions = hookProject.aiSuggestions ?? [];
    if (existingSuggestions.length > 0) {
      const mapped: HookDraftItem[] = existingSuggestions.map((s, idx) => ({
        id: `sug-${hookProject.id}-${idx}`,
        hookText: s.hookText,
        angleTag: s.angleTag ?? '',
        rationale: s.rationale ?? '',
        selected: false,
      }));
      setHooks((prev) => (prev.length === 0 ? mapped : prev));
      setPreviewHookId((prev) => prev ?? mapped[0]?.id ?? null);
    }
  }, [hookProject]);

  // Poll while rendering variations
  const isRendering = Boolean(
    hookProject?.variations.some((v) =>
      ['QUEUED', 'RENDERING'].includes(v.renderStatus),
    ),
  );
  useEffect(() => {
    if (!isRendering) return;
    const timer = window.setInterval(() => {
      void hookProjectQuery.refetch();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isRendering, hookProjectQuery]);

  const selectedHooks = useMemo(
    () => hooks.filter((h) => h.selected && h.hookText.trim().length > 0),
    [hooks],
  );

  const activePreviewHook = useMemo(() => {
    const byId = hooks.find((h) => h.id === previewHookId);
    if (byId) return byId;
    if (selectedHooks.length > 0) return selectedHooks[0];
    return hooks[0] ?? null;
  }, [hooks, previewHookId, selectedHooks]);

  const productNameFromMeta =
    typeof selectedVideo?.metadata?.productName === 'string'
      ? selectedVideo.metadata.productName
      : '';

  const handleUploadVideos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (!companyId) {
      setError('Select a client in the top bar before uploading a video.');
      return;
    }
    setError(null);
    setFeedback(null);
    setUploadingVideos(true);
    const list = Array.from(files);
    let lastUploaded: StudioAssetDTO | null = null;
    try {
      for (let idx = 0; idx < list.length; idx += 1) {
        const file = list[idx];
        setUploadProgressText(
          `Uploading ${idx + 1}/${list.length}: ${file.name} (0%)`,
        );
        const meta = await probeBrowserVideoMeta(file);
        const formData = new FormData();
        formData.append('file', file);
        formData.append('companyId', companyId);
        if (projectId) formData.append('projectId', projectId);
        formData.append('title', file.name.replace(/\.[^.]+$/, ''));
        if (meta.durationSec) {
          formData.append('durationSec', String(meta.durationSec));
        }
        if (meta.width) formData.append('width', String(meta.width));
        if (meta.height) formData.append('height', String(meta.height));

        const uploaded = await uploadStudioMultipart<StudioAssetDTO>({
          store,
          endpointPath: '/portal/delivery-studio/videos/upload',
          formData,
          onProgress: (pct) => {
            setUploadProgressText(
              `Uploading ${idx + 1}/${list.length}: ${file.name} (${pct}%)`,
            );
          },
        });
        if (uploaded) {
          lastUploaded = uploaded;
        }
      }
      await onRefreshWorkspace();
      if (lastUploaded && onSelectVideo) {
        onSelectVideo(lastUploaded);
      }
      setFeedback(
        list.length === 1
          ? `Uploaded "${lastUploaded?.title || list[0].name}" — ready for text hooks & variations.`
          : `Uploaded ${list.length} videos — ready for text hooks & variations.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to upload video for hook variations.',
      );
    } finally {
      setUploadingVideos(false);
      setUploadProgressText(null);
    }
  };

  const handleDeleteSelectedVideo = async () => {
    if (!selectedVideo) return;
    setDeletingVideo(true);
    setError(null);
    setFeedback(null);
    const deletedId = selectedVideo.id;
    const deletedTitle = selectedVideo.title;
    try {
      await archiveAssetMutation({
        variables: { assetId: deletedId },
      });
      setConfirmDeleteVideoId(null);
      const nextVideo = videos.find((v) => v.id !== deletedId) ?? null;
      onSelectVideo?.(nextVideo);
      await onRefreshWorkspace();
      setFeedback(`Deleted video "${deletedTitle}".`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to delete video.',
      );
    } finally {
      setDeletingVideo(false);
    }
  };

  const renderSourceBar = () => (
    <StyledSourceBar>
      <div
        style={{
          alignItems: 'center',
          display: 'flex',
          flex: 1,
          flexWrap: 'wrap',
          gap: 10,
          minWidth: 240,
        }}
      >
        <strong style={{ fontSize: 13 }}>Source Video</strong>
        {videos.length > 0 ? (
          <StyledSourceSelect
            value={selectedVideo?.id ?? ''}
            onChange={(e) => {
              const found = videos.find((v) => v.id === e.target.value);
              if (found && onSelectVideo) onSelectVideo(found);
            }}
          >
            {videos.map((v) => {
              const sourceTag =
                v.providerUsed === 'editor'
                  ? 'Edited'
                  : v.providerUsed === 'upload'
                    ? 'Uploaded'
                    : 'AI';
              const dur = v.mediaMeta?.durationSec
                ? ` · ${Math.round(v.mediaMeta.durationSec)}s`
                : '';
              return (
                <option key={v.id} value={v.id}>
                  [{sourceTag}] {v.title}
                  {dur}
                </option>
              );
            })}
          </StyledSourceSelect>
        ) : (
          <span
            style={{
              color: themeCssVariables.font.color.tertiary,
              fontSize: 12,
            }}
          >
            Upload your own MP4/MOV/WebM video or generate one in Step 2.
          </span>
        )}
      </div>

      <div
        style={{
          alignItems: 'center',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        {selectedVideo && companyId && (
          <StyledSubtleButton
            type="button"
            disabled={uploadingVideos || deletingVideo}
            onClick={() => setEditorOpen(true)}
            title="Trim this video or stitch another clip onto it before rendering text hook variations"
          >
            ✂ Trim / Add Clips
          </StyledSubtleButton>
        )}

        {selectedVideo &&
          (confirmDeleteVideoId === selectedVideo.id ? (
            <>
              <StyledSubtleButton
                type="button"
                disabled={deletingVideo}
                onClick={() => void handleDeleteSelectedVideo()}
                style={{
                  borderColor: themeCssVariables.color.red,
                  color: themeCssVariables.color.red11,
                }}
              >
                {deletingVideo ? 'Deleting…' : 'Confirm Delete'}
              </StyledSubtleButton>
              <StyledSubtleButton
                type="button"
                disabled={deletingVideo}
                onClick={() => setConfirmDeleteVideoId(null)}
              >
                Cancel
              </StyledSubtleButton>
            </>
          ) : (
            <StyledSubtleButton
              type="button"
              disabled={uploadingVideos || deletingVideo}
              onClick={() => setConfirmDeleteVideoId(selectedVideo.id)}
              title="Delete this uploaded or generated video"
            >
              Delete
            </StyledSubtleButton>
          ))}

        <StyledUploadLabel disabled={!companyId || uploadingVideos}>
          {uploadingVideos
            ? uploadProgressText || 'Uploading…'
            : '+ Upload Video(s)'}
          <input
            type="file"
            accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
            multiple
            disabled={!companyId || uploadingVideos}
            onChange={(e) => {
              void handleUploadVideos(e.target.files);
              e.target.value = '';
            }}
          />
        </StyledUploadLabel>
      </div>
    </StyledSourceBar>
  );

  if (!selectedVideo) {
    return (
      <StyledStageWrapper>
        {renderSourceBar()}
        {error && (
          <StyledStatusBanner
            style={{
              borderColor: themeCssVariables.color.red,
              color: themeCssVariables.color.red11,
            }}
          >
            {error}
          </StyledStatusBanner>
        )}
        {feedback && <StyledStatusBanner>{feedback}</StyledStatusBanner>}
        <StyledEmptyCard>
          Upload an MP4, MOV, or WebM video using{' '}
          <strong>+ Upload Video(s)</strong> above, or approve an AI video from
          Step 2 to create text hook variations and save directly to Google
          Drive.
        </StyledEmptyCard>
      </StyledStageWrapper>
    );
  }

  const parsedExampleHooks = hookExamplesText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 20);

  const hasCustomPromptOrExamples = Boolean(
    brandHookPreset ||
      hookMasterPrompt.trim() !== DEFAULT_TEXT_HOOK_MASTER_PROMPT.trim() ||
      parsedExampleHooks.length > 0 ||
      hookCustomDirection.trim().length > 0,
  );

  const handleSaveBrandHookPrompt = async () => {
    setError(null);
    setFeedback(null);
    const cleaned = hookMasterPrompt.trim();
    if (!cleaned) {
      setError('Master prompt cannot be empty.');
      return;
    }
    setBusySavePrompt(true);
    try {
      const targetBrandPreset =
        sortedHookPresets.find(
          (p) => p.id === selectedHookPresetId && p.companyId === companyId,
        ) ?? brandHookPreset;
      await upsertPresetMutation({
        variables: {
          input: {
            ...(targetBrandPreset ? { id: targetBrandPreset.id } : {}),
            companyId: companyId ?? null,
            projectId: projectId ?? null,
            kind: 'TEXT_HOOK',
            name:
              targetBrandPreset?.name ||
              (clientName
                ? `${clientName} Text Hooks`
                : 'Brand Text Hooks'),
            description: clientName
              ? `Brand text-hook master prompt for ${clientName}`
              : 'Brand text-hook master prompt',
            masterPrompt: cleaned,
            examplesJson: parsedExampleHooks,
            isDefault: true,
          },
        },
      });
      await onRefreshWorkspace();
      setFeedback(
        `Saved text-hook prompt & ${parsedExampleHooks.length} example${parsedExampleHooks.length === 1 ? '' : 's'} for ${clientName || 'this brand'}.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to save brand text-hook prompt.',
      );
    } finally {
      setBusySavePrompt(false);
    }
  };

  const handleSuggestHooks = async () => {
    setError(null);
    setFeedback(null);
    setBusySuggest(true);
    try {
      const activePreset =
        sortedHookPresets.find((p) => p.id === selectedHookPresetId) ??
        sortedHookPresets[0];
      const res = await suggestHooksMutation({
        variables: {
          input: {
            assetId: selectedVideo.id,
            hookPresetId: activePreset?.id ?? undefined,
            masterPrompt: hookMasterPrompt.trim() || undefined,
            exampleHooks:
              parsedExampleHooks.length > 0 ? parsedExampleHooks : undefined,
            customDirection: hookCustomDirection.trim() || undefined,
            suggestionCount: 6,
          },
        },
      });
      const suggestions =
        res.data?.suggestDeliveryStudioVideoHooks?.hookProject?.aiSuggestions ??
        [];
      const mapped: HookDraftItem[] = suggestions.map((s, idx) => ({
        id: `ai-${Date.now()}-${idx}`,
        hookText: s.hookText,
        angleTag: s.angleTag ?? '',
        rationale: s.rationale ?? '',
        selected: hooks.length === 0 ? idx < 3 : false,
      }));
      setHooks((prev) => {
        if (prev.length === 0) return mapped;
        const seen = new Set(
          prev.map((h) => h.hookText.trim().toLowerCase()),
        );
        const fresh = mapped.filter(
          (m) => !seen.has(m.hookText.trim().toLowerCase()),
        );
        return [...prev, ...fresh];
      });
      setPreviewHookId((prev) => prev ?? mapped[0]?.id ?? null);
      void hookProjectQuery.refetch();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to suggest text hooks.',
      );
    } finally {
      setBusySuggest(false);
    }
  };

  const handleMoveHook = (id: string, delta: -1 | 1) => {
    setHooks((prev) => {
      const idx = prev.findIndex((h) => h.id === id);
      if (idx < 0) return prev;
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const handleDeleteHook = (id: string) => {
    setHooks((prev) => {
      const next = prev.filter((h) => h.id !== id);
      if (previewHookId === id) {
        setPreviewHookId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleAddCustomHook = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customHookInput.trim();
    if (!cleaned) return;
    const item: HookDraftItem = {
      id: `custom-${Date.now()}`,
      hookText: cleaned,
      angleTag: 'Custom',
      rationale: '',
      selected: true,
    };
    setHooks((prev) => [...prev, item]);
    setPreviewHookId(item.id);
    setCustomHookInput('');
  };

  const applyStylePreset = (presetKey: OverlayVisualStyle['presetKey']) => {
    const preset = STYLE_PRESET_MAP[presetKey];
    setVisualStyle((prev) => ({
      ...prev,
      presetKey,
      ...preset.style,
    }));
  };

  const buildStylePayload = (): HookStyleConfig => ({
    preset: visualStyle.presetKey,
    fontFamily: visualStyle.fontFamily,
    fontSizePct: visualStyle.fontSizePct,
    fontWeight: visualStyle.fontWeight,
    lineHeight: visualStyle.lineHeight,
    textAlign: visualStyle.textAlign,
    uppercase: visualStyle.uppercase,
    textColor: visualStyle.textColor,
    backgroundColor: visualStyle.backgroundColor,
    backgroundOpacity: visualStyle.backgroundOpacity,
    xPct: visualStyle.xPct,
    yPct: visualStyle.yPct,
    maxWidthPct: visualStyle.maxWidthPct,
    backgroundRadiusPx: visualStyle.backgroundRadiusPx,
    paddingXPx: visualStyle.paddingXPx,
    paddingYPx: visualStyle.paddingYPx,
    strokeWidthPx: visualStyle.strokeWidthPx,
    strokeColor: visualStyle.strokeColor,
    shadowEnabled: visualStyle.shadowEnabled,
    fadeInSec: 0.15,
    fadeOutSec: 0.15,
  });

  const handleSaveClientDefault = async () => {
    setError(null);
    setFeedback(null);
    setBusySaveDefault(true);
    try {
      await saveHookDefaultMutation({
        variables: {
          input: {
            companyId: companyId ?? null,
            styleConfig: buildStylePayload(),
            startSec,
            durationSec,
          },
        },
      });
      setFeedback('Saved as client default for future videos.');
      await onRefreshWorkspace();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save client default.',
      );
    } finally {
      setBusySaveDefault(false);
    }
  };

  const effectiveSmartName =
    smartNameInput.trim() || String(nextDriveSequence || 1);

  const parsedSmartSeqNum = /^\d+$/.test(effectiveSmartName)
    ? Number.parseInt(effectiveSmartName, 10)
    : nextDriveSequence;

  const resolveDriveRoutingInput = (withVariations: boolean) => {
    const activeRootFolderId =
      driveInfo?.selectedRootFolderId ||
      selectedRootFolderId ||
      driveInfo?.rootFolderId ||
      null;
    const containerFolderId =
      selectedMonthFolderId || activeMonthFolder?.id || null;

    if (driveMode === 'EXISTING' && selectedDriveFolderId) {
      return {
        driveRootFolderId: activeRootFolderId,
        driveTargetFolderId: selectedDriveFolderId,
        driveSubfolderName: null,
        driveSequenceNumber: parsedSmartSeqNum,
        ...(withVariations
          ? {
              driveItemFolderName: effectiveSmartName,
              includeOriginalInVariationFolder,
            }
          : { driveFileBaseName: effectiveSmartName }),
      };
    }

    if (driveMode === 'CUSTOM' && customSubfolderName.trim()) {
      const customName = customSubfolderName.trim();
      return {
        driveRootFolderId: activeRootFolderId,
        driveTargetFolderId: containerFolderId,
        driveSubfolderName: withVariations ? null : customName,
        driveSequenceNumber: parsedSmartSeqNum,
        ...(withVariations
          ? {
              driveItemFolderName: customName,
              includeOriginalInVariationFolder,
            }
          : { driveFileBaseName: effectiveSmartName }),
      };
    }

    // Smart Auto mode:
    // - 0 hooks -> directly inside selected month folder as "<nextSeq>.mp4" (e.g. November / 21.mp4)
    // - 1+ hooks -> creates folder "<nextSeq>/" inside month folder with v1.mp4, v2.mp4, v3.mp4 (+ optional original.mp4)
    return {
      driveRootFolderId: activeRootFolderId,
      driveTargetFolderId: containerFolderId,
      driveSubfolderName: null,
      driveSequenceNumber: parsedSmartSeqNum,
      ...(withVariations
        ? {
            driveItemFolderName: effectiveSmartName,
            includeOriginalInVariationFolder,
          }
        : { driveFileBaseName: effectiveSmartName }),
    };
  };

  const handleSaveOrRender = async () => {
    setError(null);
    setFeedback(null);
    setBusySave(true);
    const hasVariations = selectedHooks.length > 0;
    const driveRouting = resolveDriveRoutingInput(hasVariations);

    try {
      if (!hasVariations) {
        // 0 hooks selected -> save clean approved raw video straight to Drive
        const res = await saveVideoToDriveMutation({
          variables: {
            input: {
              assetId: selectedVideo.id,
              ...driveRouting,
            },
          },
        });
        const synced = res.data?.saveDeliveryStudioVideoToDrive?.queuedDriveSync;
        setFeedback(
          synced
            ? `Queued "${effectiveSmartName}.mp4" for Google Drive sync.`
            : 'Video saved to Deliverables (connect Google Drive to auto-sync).',
        );
        void driveFoldersQuery.refetch();
        await onRefreshWorkspace();
        return;
      }

      // Render native-resolution WYSIWYG Canvas PNG overlays for every selected hook
      // so Google Fonts & custom uploaded TTF/OTF fonts match preview 100% in final MP4s!
      const fullStyle = buildStylePayload();
      const targetWidth = selectedVideo.mediaMeta?.width || 1080;
      const targetHeight = selectedVideo.mediaMeta?.height || 1920;
      const preparedHooks = await Promise.all(
        selectedHooks.map(async (h) => {
          let overlayPngDataUrl: string | undefined;
          try {
            const blob = await renderHookOverlayToPngBlob({
              width: targetWidth,
              height: targetHeight,
              hookText: h.hookText.trim(),
              style: fullStyle,
            });
            overlayPngDataUrl = await blobToDataUrl(blob);
          } catch {
            // Fall back to server-side renderer if browser canvas fails
          }
          return {
            hookText: h.hookText.trim(),
            angleTag: h.angleTag,
            rationale: h.rationale,
            startSec,
            endSec: Number((startSec + durationSec).toFixed(2)),
            ...(overlayPngDataUrl ? { overlayPngDataUrl } : {}),
          };
        }),
      );

      // N hooks selected -> render N variations via FFmpeg & sync all to Drive
      await renderHooksMutation({
        variables: {
          input: {
            assetId: selectedVideo.id,
            stylePreset: visualStyle.presetKey,
            styleConfig: fullStyle,
            syncToDrive: true,
            ...driveRouting,
            hooks: preparedHooks,
          },
        },
      });
      setFeedback(
        `Rendering ${selectedHooks.length} variation${selectedHooks.length === 1 ? '' : 's'}${includeOriginalInVariationFolder ? ' + original.mp4' : ''} into folder "${effectiveSmartName}" & syncing to Google Drive…`,
      );
      await hookProjectQuery.refetch();
      void driveFoldersQuery.refetch();
      await onRefreshWorkspace();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save video to Drive.',
      );
    } finally {
      setBusySave(false);
    }
  };

  const updateOverlayPositionFromPointer = (
    rect: DOMRect,
    clientX: number,
    clientY: number,
  ) => {
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPct = Math.round(
      Math.max(15, Math.min(85, ((clientX - rect.left) / rect.width) * 100)),
    );
    const yPct = Math.round(
      Math.max(12, Math.min(88, ((clientY - rect.top) / rect.height) * 100)),
    );
    setVisualStyle((prev) => ({ ...prev, xPct, yPct }));
  };

  const showOverlayNow =
    Boolean(activePreviewHook?.hookText.trim()) &&
    (!isPlaying ||
      (currentVideoTime >= startSec &&
        currentVideoTime <= startSec + durationSec));

  const previewFontPx = Math.max(12, Math.round(visualStyle.fontSizePct * 3.8));

  return (
    <StyledStageWrapper>
      {renderSourceBar()}
      <StyledStageGrid>
      <StyledPreviewColumn>
        <StyledVideoFrame
          style={{ cursor: styleOpen ? 'crosshair' : 'default' }}
          onPointerDown={(e) => {
            if (!styleOpen) return;
            setDraggingOverlay(true);
            updateOverlayPositionFromPointer(
              e.currentTarget.getBoundingClientRect(),
              e.clientX,
              e.clientY,
            );
          }}
          onPointerMove={(e) => {
            if (!draggingOverlay) return;
            updateOverlayPositionFromPointer(
              e.currentTarget.getBoundingClientRect(),
              e.clientX,
              e.clientY,
            );
          }}
          onPointerUp={() => setDraggingOverlay(false)}
          onPointerLeave={() => setDraggingOverlay(false)}
        >
          <video
            src={studioMediaUrl(selectedVideo.mediaPath)}
            poster={studioMediaUrl(selectedVideo.thumbnailPath)}
            controls
            playsInline
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onTimeUpdate={(e) =>
              setCurrentVideoTime(e.currentTarget.currentTime)
            }
          />

          {showOverlayNow && activePreviewHook && (
            <StyledOverlayAnchor
              style={{
                left: `${visualStyle.xPct}%`,
                top: `${visualStyle.yPct}%`,
                maxWidth: `${visualStyle.maxWidthPct}%`,
              }}
            >
              <div
                style={{
                  background:
                    visualStyle.backgroundOpacity > 0.01
                      ? hexToRgba(
                          visualStyle.backgroundColor,
                          visualStyle.backgroundOpacity,
                        )
                      : 'transparent',
                  borderRadius: `${visualStyle.backgroundRadiusPx}px`,
                  color: visualStyle.textColor,
                  fontFamily: visualStyle.fontFamily,
                  fontSize: `${previewFontPx}px`,
                  fontWeight: visualStyle.fontWeight,
                  lineHeight: visualStyle.lineHeight,
                  padding:
                    visualStyle.backgroundOpacity > 0.01
                      ? '7px 12px'
                      : '2px 4px',
                  textAlign: visualStyle.textAlign,
                  textTransform: visualStyle.uppercase ? 'uppercase' : 'none',
                  WebkitTextStroke:
                    visualStyle.strokeWidthPx > 0
                      ? `${Math.min(3, visualStyle.strokeWidthPx * 0.6)}px ${visualStyle.strokeColor}`
                      : undefined,
                  textShadow:
                    visualStyle.shadowEnabled ||
                    visualStyle.strokeWidthPx > 0 ||
                    visualStyle.backgroundOpacity <= 0.01
                      ? visualStyle.strokeWidthPx > 0
                        ? `0 0 2px ${visualStyle.strokeColor}, 0 2px 6px rgba(0,0,0,0.75)`
                        : '0 2px 8px rgba(0,0,0,0.75)'
                      : 'none',
                  wordBreak: 'break-word',
                }}
              >
                {visualStyle.uppercase
                  ? activePreviewHook.hookText.toUpperCase()
                  : activePreviewHook.hookText}
              </div>
            </StyledOverlayAnchor>
          )}
        </StyledVideoFrame>

        <StyledPreviewCaption>
          <span>{selectedVideo.title}</span>
          <span>
            {styleOpen
              ? 'Click video to reposition'
              : activePreviewHook
                ? `Previewing hook · ${startSec}s–${(startSec + durationSec).toFixed(1)}s`
                : 'Clean video (no hook)'}
          </span>
        </StyledPreviewCaption>
      </StyledPreviewColumn>

      <StyledRightColumn>
        <StyledPanel>
          <StyledPanelHeader>
            <div>
              <h4>Text Hooks</h4>
              <span>
                Select 0 to save raw video, or check hooks to render variations
              </span>
            </div>
            <StyledHeaderActions>
              <StyledSubtleButton
                type="button"
                onClick={() => setPromptOpen((prev) => !prev)}
                title="View & edit the AI Text-Hook master prompt and working examples for this brand"
              >
                {promptOpen
                  ? 'Hide Prompt'
                  : hasCustomPromptOrExamples
                    ? 'Prompt ⚙ · Custom'
                    : 'Prompt ⚙'}
              </StyledSubtleButton>
              <StyledSubtleButton
                type="button"
                disabled={busySuggest}
                onClick={() => void handleSuggestHooks()}
              >
                {busySuggest ? 'Analyzing video…' : '✦ Suggest with AI'}
              </StyledSubtleButton>
            </StyledHeaderActions>
          </StyledPanelHeader>

          {promptOpen && (
            <StyledPromptDrawer>
              {sortedHookPresets.length > 0 && (
                <StyledPromptField>
                  Hook Prompt Preset
                  <select
                    value={selectedHookPresetId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedHookPresetId(nextId);
                      const picked = sortedHookPresets.find(
                        (p) => p.id === nextId,
                      );
                      if (picked) {
                        setHookMasterPrompt(
                          picked.masterPrompt?.trim() ||
                            DEFAULT_TEXT_HOOK_MASTER_PROMPT,
                        );
                        setHookExamplesText(
                          (picked.examplesJson ?? [])
                            .filter(Boolean)
                            .join('\n'),
                        );
                      } else {
                        setHookMasterPrompt(DEFAULT_TEXT_HOOK_MASTER_PROMPT);
                        setHookExamplesText('');
                      }
                    }}
                  >
                    <option value="">Workspace Default Prompt</option>
                    {sortedHookPresets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.companyId === companyId ? '[Brand] ' : ''}
                        {preset.name}
                      </option>
                    ))}
                  </select>
                </StyledPromptField>
              )}

              <StyledPromptField>
                AI Master Prompt ({clientName || 'Active Brand'})
                <textarea
                  value={hookMasterPrompt}
                  onChange={(e) => setHookMasterPrompt(e.target.value)}
                  placeholder="Describe voice, hook structure, angles, and rules for this brand…"
                />
              </StyledPromptField>

              <StyledPromptField>
                Working Example Hooks (one per line)
                <textarea
                  style={{ minHeight: 62 }}
                  value={hookExamplesText}
                  onChange={(e) => setHookExamplesText(e.target.value)}
                  placeholder="Paste hooks that already worked for this brand (one per line)…"
                />
              </StyledPromptField>

              <StyledPromptField>
                One-off direction for this video (optional)
                <input
                  type="text"
                  value={hookCustomDirection}
                  onChange={(e) => setHookCustomDirection(e.target.value)}
                  placeholder="e.g. Focus on winter drop urgency or oversized fit"
                />
              </StyledPromptField>

              <StyledPromptActions>
                <StyledHeaderActions>
                  <StyledSubtleButton
                    type="button"
                    disabled={busySavePrompt}
                    onClick={() => void handleSaveBrandHookPrompt()}
                  >
                    {busySavePrompt
                      ? 'Saving…'
                      : clientName
                        ? `Save for ${clientName}`
                        : 'Save Brand Prompt'}
                  </StyledSubtleButton>
                  <StyledSubtleButton
                    type="button"
                    disabled={busySavePrompt}
                    onClick={() =>
                      setHookMasterPrompt(DEFAULT_TEXT_HOOK_MASTER_PROMPT)
                    }
                  >
                    Reset
                  </StyledSubtleButton>
                </StyledHeaderActions>
                <span
                  style={{
                    color: themeCssVariables.font.color.tertiary,
                    fontSize: 11,
                  }}
                >
                  {parsedExampleHooks.length} example
                  {parsedExampleHooks.length === 1 ? '' : 's'} active
                </span>
              </StyledPromptActions>
            </StyledPromptDrawer>
          )}

          {hooks.length > 0 && (
            <StyledHookList>
              {hooks.map((item, index) => (
                <StyledHookRow
                  key={item.id}
                  data-selected={item.selected}
                  data-previewing={activePreviewHook?.id === item.id}
                  onClick={() => setPreviewHookId(item.id)}
                >
                  <input
                    type="checkbox"
                    checked={item.selected}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setHooks((prev) =>
                        prev.map((h) =>
                          h.id === item.id ? { ...h, selected: checked } : h,
                        ),
                      );
                      setPreviewHookId(item.id);
                    }}
                    onClick={(e) => e.stopPropagation()}
                  />
                  <input
                    type="text"
                    value={item.hookText}
                    onChange={(e) => {
                      const text = e.target.value;
                      setHooks((prev) =>
                        prev.map((h) =>
                          h.id === item.id ? { ...h, hookText: text } : h,
                        ),
                      );
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPreviewHookId(item.id);
                    }}
                  />
                  {item.angleTag && (
                    <StyledAnglePill>{item.angleTag}</StyledAnglePill>
                  )}
                  <StyledHookMiniBtn
                    type="button"
                    disabled={index === 0}
                    title="Move hook up"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleMoveHook(item.id, -1);
                    }}
                  >
                    ↑
                  </StyledHookMiniBtn>
                  <StyledHookMiniBtn
                    type="button"
                    disabled={index === hooks.length - 1}
                    title="Move hook down"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleMoveHook(item.id, 1);
                    }}
                  >
                    ↓
                  </StyledHookMiniBtn>
                  <StyledHookMiniBtn
                    type="button"
                    $danger
                    title="Delete hook"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteHook(item.id);
                    }}
                  >
                    ×
                  </StyledHookMiniBtn>
                </StyledHookRow>
              ))}
            </StyledHookList>
          )}

          <StyledAddHookForm onSubmit={handleAddCustomHook}>
            <input
              type="text"
              placeholder="Write a custom text hook and press Enter…"
              value={customHookInput}
              onChange={(e) => setCustomHookInput(e.target.value)}
            />
            <StyledSubtleButton
              type="submit"
              disabled={!customHookInput.trim()}
            >
              + Add
            </StyledSubtleButton>
          </StyledAddHookForm>
        </StyledPanel>

        <StyledPanel>
          <StyledToggleHeader
            type="button"
            onClick={() => setStyleOpen((prev) => !prev)}
          >
            <span>
              Style &amp; timing ⚙{' '}
              {hasClientHookDefault && <small>· Client default</small>}
            </span>
            <small>{styleOpen ? 'Hide' : 'Customize'}</small>
          </StyledToggleHeader>

          {styleOpen && (
            <>
              <StyledPresetRow>
                {(
                  Object.keys(
                    STYLE_PRESET_MAP,
                  ) as OverlayVisualStyle['presetKey'][]
                ).map((key) => (
                  <StyledPresetChip
                    key={key}
                    type="button"
                    data-active={visualStyle.presetKey === key}
                    onClick={() => applyStylePreset(key)}
                  >
                    {STYLE_PRESET_MAP[key].label}
                  </StyledPresetChip>
                ))}
              </StyledPresetRow>

              <StyledMiniField>
                Font family (Google Fonts &amp; Custom TTF/OTF)
                <DeliveryStudioFontPicker
                  value={visualStyle.fontFamily}
                  onChange={(fontStack) =>
                    setVisualStyle((prev) => ({
                      ...prev,
                      fontFamily: fontStack,
                    }))
                  }
                />
              </StyledMiniField>

              <StyledStyleGrid>
                <StyledMiniField>
                  Font size ({visualStyle.fontSizePct.toFixed(1)}%)
                  <input
                    type="range"
                    min={2.8}
                    max={6.8}
                    step={0.2}
                    value={visualStyle.fontSizePct}
                    onChange={(e) =>
                      setVisualStyle((prev) => ({
                        ...prev,
                        fontSizePct: Number(e.target.value),
                      }))
                    }
                  />
                </StyledMiniField>
                <StyledMiniField>
                  Font weight ({visualStyle.fontWeight})
                  <input
                    type="range"
                    min={400}
                    max={900}
                    step={100}
                    value={visualStyle.fontWeight}
                    onChange={(e) =>
                      setVisualStyle((prev) => ({
                        ...prev,
                        fontWeight: Number(e.target.value),
                      }))
                    }
                  />
                </StyledMiniField>
                <StyledMiniField>
                  Vertical position ({visualStyle.yPct}%)
                  <input
                    type="range"
                    min={12}
                    max={85}
                    step={1}
                    value={visualStyle.yPct}
                    onChange={(e) =>
                      setVisualStyle((prev) => ({
                        ...prev,
                        yPct: Number(e.target.value),
                      }))
                    }
                  />
                </StyledMiniField>
                <StyledMiniField>
                  Horizontal position ({visualStyle.xPct}%)
                  <input
                    type="range"
                    min={15}
                    max={85}
                    step={1}
                    value={visualStyle.xPct}
                    onChange={(e) =>
                      setVisualStyle((prev) => ({
                        ...prev,
                        xPct: Number(e.target.value),
                      }))
                    }
                  />
                </StyledMiniField>
                <StyledMiniField>
                  Box width ({visualStyle.maxWidthPct}%)
                  <input
                    type="range"
                    min={45}
                    max={95}
                    step={1}
                    value={visualStyle.maxWidthPct}
                    onChange={(e) =>
                      setVisualStyle((prev) => ({
                        ...prev,
                        maxWidthPct: Number(e.target.value),
                      }))
                    }
                  />
                </StyledMiniField>
                <StyledMiniField>
                  Line height ({visualStyle.lineHeight.toFixed(2)})
                  <input
                    type="range"
                    min={1.0}
                    max={1.6}
                    step={0.04}
                    value={visualStyle.lineHeight}
                    onChange={(e) =>
                      setVisualStyle((prev) => ({
                        ...prev,
                        lineHeight: Number(e.target.value),
                      }))
                    }
                  />
                </StyledMiniField>
                <StyledMiniField>
                  Bg opacity ({Math.round(visualStyle.backgroundOpacity * 100)}%)
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.04}
                    value={visualStyle.backgroundOpacity}
                    onChange={(e) =>
                      setVisualStyle((prev) => ({
                        ...prev,
                        backgroundOpacity: Number(e.target.value),
                      }))
                    }
                  />
                </StyledMiniField>
                <StyledMiniField>
                  Corner radius ({visualStyle.backgroundRadiusPx}px)
                  <input
                    type="range"
                    min={0}
                    max={32}
                    step={2}
                    value={visualStyle.backgroundRadiusPx}
                    onChange={(e) =>
                      setVisualStyle((prev) => ({
                        ...prev,
                        backgroundRadiusPx: Number(e.target.value),
                      }))
                    }
                  />
                </StyledMiniField>
                <StyledMiniField>
                  Outline width ({visualStyle.strokeWidthPx}px)
                  <input
                    type="range"
                    min={0}
                    max={8}
                    step={1}
                    value={visualStyle.strokeWidthPx}
                    onChange={(e) =>
                      setVisualStyle((prev) => ({
                        ...prev,
                        strokeWidthPx: Number(e.target.value),
                      }))
                    }
                  />
                </StyledMiniField>
                <StyledMiniField>
                  Outline color
                  <input
                    type="color"
                    value={visualStyle.strokeColor}
                    onChange={(e) =>
                      setVisualStyle((prev) => ({
                        ...prev,
                        strokeColor: e.target.value,
                      }))
                    }
                  />
                </StyledMiniField>
                <StyledMiniField>
                  Start time (sec)
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step={0.1}
                    value={startSec}
                    onChange={(e) =>
                      setStartSec(Math.max(0, Number(e.target.value) || 0))
                    }
                  />
                </StyledMiniField>
                <StyledMiniField>
                  Duration (sec)
                  <input
                    type="number"
                    min={0.5}
                    max={20}
                    step={0.1}
                    value={durationSec}
                    onChange={(e) =>
                      setDurationSec(
                        Math.max(0.5, Number(e.target.value) || 3.5),
                      )
                    }
                  />
                </StyledMiniField>
                <StyledMiniField>
                  Text color
                  <input
                    type="color"
                    value={visualStyle.textColor}
                    onChange={(e) =>
                      setVisualStyle((prev) => ({
                        ...prev,
                        textColor: e.target.value,
                      }))
                    }
                  />
                </StyledMiniField>
                <StyledMiniField>
                  Background color
                  <input
                    type="color"
                    value={visualStyle.backgroundColor}
                    onChange={(e) =>
                      setVisualStyle((prev) => ({
                        ...prev,
                        backgroundColor: e.target.value,
                      }))
                    }
                  />
                </StyledMiniField>
              </StyledStyleGrid>

              <StyledPresetRow>
                {(['left', 'center', 'right'] as const).map((align) => (
                  <StyledPresetChip
                    key={align}
                    type="button"
                    data-active={visualStyle.textAlign === align}
                    onClick={() =>
                      setVisualStyle((prev) => ({ ...prev, textAlign: align }))
                    }
                  >
                    Align {align}
                  </StyledPresetChip>
                ))}
                <StyledPresetChip
                  type="button"
                  data-active={visualStyle.uppercase}
                  onClick={() =>
                    setVisualStyle((prev) => ({
                      ...prev,
                      uppercase: !prev.uppercase,
                    }))
                  }
                >
                  ALL CAPS
                </StyledPresetChip>
                <StyledPresetChip
                  type="button"
                  data-active={visualStyle.shadowEnabled}
                  onClick={() =>
                    setVisualStyle((prev) => ({
                      ...prev,
                      shadowEnabled: !prev.shadowEnabled,
                    }))
                  }
                >
                  Drop Shadow
                </StyledPresetChip>
              </StyledPresetRow>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <StyledSubtleButton
                  type="button"
                  disabled={busySaveDefault}
                  onClick={() => void handleSaveClientDefault()}
                >
                  {busySaveDefault ? 'Saving…' : 'Save as client default'}
                </StyledSubtleButton>
              </div>
            </>
          )}
        </StyledPanel>

        <StyledPanel>
          <StyledPanelHeader>
            <div>
              <h4>Google Drive Save</h4>
              <span>
                {driveInfo?.connected
                  ? driveInfo.clientMapped && driveInfo.rootFolderName
                    ? (driveInfo.rootFolders?.length ?? 0) > 1
                      ? `${driveInfo.rootFolders?.length} main folders linked · Active: ${driveInfo.rootFolderName}`
                      : `Linked · ${driveInfo.rootFolderName}`
                    : 'Drive connected — link a client folder for smart month routing'
                  : 'Connect Drive in Deliverables to auto-sync'}
              </span>
            </div>
            {companyId && (
              <Link
                to={`/delivery?view=clients&clientCompany=${companyId}&clientSection=services`}
                style={{
                  color: themeCssVariables.color.blue,
                  fontSize: 11,
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                {driveInfo?.clientMapped ? 'Manage folders ⚙' : 'Set up folder ⚙'}
              </Link>
            )}
          </StyledPanelHeader>

          {driveInfo?.connected &&
            driveInfo.clientMapped &&
            (driveInfo.rootFolders?.length ?? 0) > 1 && (
              <StyledDriveRootRow>
                {(driveInfo.rootFolders ?? []).map((rf) => {
                  const activeId =
                    driveInfo.selectedRootFolderId ||
                    selectedRootFolderId ||
                    driveInfo.rootFolderId;
                  const isActive = activeId === rf.id;
                  return (
                    <StyledDriveRootPill
                      key={rf.id}
                      type="button"
                      $active={isActive}
                      title={
                        rf.label
                          ? `${rf.label} — ${rf.name}${rf.isDefault ? ' (Default)' : ''}`
                          : `${rf.name}${rf.isDefault ? ' (Default)' : ''}`
                      }
                      onClick={() => {
                        setSelectedRootFolderId(rf.id);
                        setSelectedMonthFolderId('');
                        setDriveMode('AUTO');
                        setSelectedDriveFolderId('');
                        setSelectedDriveFolderName('');
                        setSmartNameTouched(false);
                      }}
                    >
                      <span>{rf.isDefault ? '★' : '📁'}</span>
                      <span>{rf.label ? `${rf.label} · ${rf.name}` : rf.name}</span>
                    </StyledDriveRootPill>
                  );
                })}
              </StyledDriveRootRow>
            )}

          {driveInfo?.connected && (
            <StyledDriveSummaryBox>
              <StyledDriveSummaryRow>
                <span>
                  Main folder:{' '}
                  {driveInfo.clientMapped && driveInfo.rootFolderName ? (
                    <a
                      href={
                        driveInfo.rootFolderWebUrl ||
                        (driveInfo.rootFolderId
                          ? `https://drive.google.com/drive/folders/${driveInfo.rootFolderId}`
                          : '#')
                      }
                      rel="noreferrer"
                      target="_blank"
                    >
                      📁 {driveInfo.rootFolderName} ↗
                    </a>
                  ) : (
                    <strong>Not linked yet</strong>
                  )}
                </span>
                <span>
                  Cycle: <strong>Day {driveInfo.monthStartDay ?? 1}</strong>
                  {driveInfo.activeCycleLabel
                    ? ` · ${driveInfo.activeCycleLabel}`
                    : ''}
                </span>
              </StyledDriveSummaryRow>

              {driveInfo.clientMapped && (
                <div>
                  Target month folder:{' '}
                  {activeMonthFolder ? (
                    <a
                      href={
                        activeMonthFolder.webViewLink ||
                        `https://drive.google.com/drive/folders/${activeMonthFolder.id}`
                      }
                      rel="noreferrer"
                      target="_blank"
                    >
                      ✓ 📁 {activeMonthFolder.name} ↗
                    </a>
                  ) : (
                    <strong>
                      Auto-creates 📁 {driveInfo.expectedMonthFolderName}
                    </strong>
                  )}
                </div>
              )}
            </StyledDriveSummaryBox>
          )}

          {driveInfo?.connected && driveInfo.clientMapped && (
            <>
              <StyledDriveSearchInput
                type="text"
                placeholder="Filter folders or items inside Drive…"
                value={driveSearchInput}
                onChange={(e) => setDriveSearchInput(e.target.value)}
              />

              {driveRootSubfolders.length > 0 && (
                <>
                  <StyledDriveSectionLabel>
                    <span>Month / Top Folders</span>
                    <span>{driveRootSubfolders.length} folders</span>
                  </StyledDriveSectionLabel>
                  <StyledDrivePillWrap>
                    {driveRootSubfolders.map((folder) => {
                      const isActive =
                        activeMonthFolder?.id === folder.id ||
                        selectedMonthFolderId === folder.id;
                      const isCurrentCycle =
                        driveInfo.matchedMonthFolder?.id === folder.id;
                      return (
                        <StyledDriveEntryPill
                          key={`month-tab:${folder.id}`}
                          type="button"
                          $kind="folder"
                          $active={isActive}
                          title={
                            isCurrentCycle
                              ? `${folder.name} (Current cycle)`
                              : folder.name
                          }
                          onClick={() => {
                            setSelectedMonthFolderId(folder.id);
                            setDriveMode('AUTO');
                            setSelectedDriveFolderId('');
                            setSelectedDriveFolderName('');
                            setSmartNameTouched(false);
                          }}
                        >
                          <span>📁</span>
                          <span>
                            {folder.name}
                            {isCurrentCycle ? ' ★' : ''}
                          </span>
                        </StyledDriveEntryPill>
                      );
                    })}
                  </StyledDrivePillWrap>
                </>
              )}

              <StyledDriveSectionLabel>
                <span>
                  Inside{' '}
                  {activeMonthFolder?.name ||
                    driveInfo.expectedMonthFolderName ||
                    'Month Folder'}
                </span>
                <span>
                  {driveFoldersQuery.loading
                    ? 'Loading…'
                    : `${driveInfo.monthFolderCount ?? 0} folders · ${driveInfo.monthVideoCount ?? 0} videos`}
                </span>
              </StyledDriveSectionLabel>

              <StyledDrivePillWrap>
                {driveMonthItems.map((entry) => {
                  const isFolder = entry.kind === 'folder';
                  const isSelectedExisting =
                    isFolder &&
                    driveMode === 'EXISTING' &&
                    selectedDriveFolderId === entry.id;
                  return (
                    <StyledDriveEntryPill
                      key={`entry:${entry.id}`}
                      type="button"
                      $kind={isFolder ? 'folder' : 'file'}
                      $active={isSelectedExisting}
                      title={
                        isFolder
                          ? `Folder "${entry.name}" — click to save directly inside this existing folder`
                          : `Existing file: ${entry.name}`
                      }
                      onClick={() => {
                        if (!isFolder) return;
                        if (isSelectedExisting) {
                          setDriveMode('AUTO');
                          setSelectedDriveFolderId('');
                          setSelectedDriveFolderName('');
                          return;
                        }
                        setDriveMode('EXISTING');
                        setSelectedDriveFolderId(entry.id);
                        setSelectedDriveFolderName(
                          `${activeMonthFolder?.name ?? 'Month'} / ${entry.name}`,
                        );
                      }}
                    >
                      <span>{isFolder ? '📁' : '🎬'}</span>
                      <span>{entry.name}</span>
                    </StyledDriveEntryPill>
                  );
                })}

                <StyledDriveEntryPill
                  type="button"
                  $kind="new"
                  $active={driveMode === 'AUTO'}
                  title="Auto-save with next available number"
                  onClick={() => {
                    setDriveMode('AUTO');
                    setSelectedDriveFolderId('');
                    setSelectedDriveFolderName('');
                    setSmartNameInput(String(nextDriveSequence));
                    setSmartNameTouched(false);
                  }}
                >
                  <span>✦</span>
                  <span>
                    {selectedHooks.length > 0
                      ? `+ New folder ${effectiveSmartName}/`
                      : `+ New ${effectiveSmartName}.mp4`}
                  </span>
                </StyledDriveEntryPill>
              </StyledDrivePillWrap>

              <StyledSmartNameRow>
                <label htmlFor="studio-smart-drive-name">
                  {selectedHooks.length > 0 ? 'Folder #' : 'Video #'}
                </label>
                <input
                  id="studio-smart-drive-name"
                  type="text"
                  value={smartNameInput}
                  placeholder={String(nextDriveSequence)}
                  onChange={(e) => {
                    setSmartNameInput(e.target.value);
                    setSmartNameTouched(true);
                    if (driveMode === 'CUSTOM') {
                      setDriveMode('AUTO');
                    }
                  }}
                />
                {smartNameTouched &&
                  smartNameInput.trim() !== String(nextDriveSequence) && (
                    <StyledSubtleButton
                      type="button"
                      onClick={() => {
                        setSmartNameInput(String(nextDriveSequence));
                        setSmartNameTouched(false);
                      }}
                      title={`Reset to auto-detected next number #${nextDriveSequence}`}
                    >
                      #{nextDriveSequence}
                    </StyledSubtleButton>
                  )}
              </StyledSmartNameRow>

              {selectedHooks.length > 0 && (
                <StyledIncludeOriginalToggle>
                  <input
                    type="checkbox"
                    checked={includeOriginalInVariationFolder}
                    onChange={(e) =>
                      setIncludeOriginalInVariationFolder(e.target.checked)
                    }
                  />
                  <div>
                    Also save clean video without hooks as{' '}
                    <strong>original.mp4</strong>
                    <small>
                      Uploaded alongside v1.mp4…v{selectedHooks.length}.mp4
                      inside folder {effectiveSmartName}/
                    </small>
                  </div>
                </StyledIncludeOriginalToggle>
              )}

              <StyledSavingPathLine>
                Saving to:{' '}
                <strong>
                  {driveInfo.rootFolderName || 'Client Drive'}
                  {' / '}
                  {driveMode === 'EXISTING' && selectedDriveFolderName
                    ? selectedHooks.length > 0
                      ? `${selectedDriveFolderName} / ${effectiveSmartName} / v1.mp4${selectedHooks.length > 1 ? `…v${selectedHooks.length}.mp4` : ''}${includeOriginalInVariationFolder ? ' + original.mp4' : ''}`
                      : `${selectedDriveFolderName} / ${effectiveSmartName}.mp4`
                    : `${activeMonthFolder?.name || driveInfo.expectedMonthFolderName || 'Active Month'} / ${
                        selectedHooks.length > 0
                          ? `${effectiveSmartName} / v1.mp4${selectedHooks.length > 1 ? `…v${selectedHooks.length}.mp4` : ''}${includeOriginalInVariationFolder ? ' + original.mp4' : ''}`
                          : `${effectiveSmartName}.mp4`
                      }`}
                </strong>
                {productNameFromMeta ? (
                  <span style={{ display: 'block', marginTop: 2, opacity: 0.8 }}>
                    Product: {productNameFromMeta}
                  </span>
                ) : null}
              </StyledSavingPathLine>
            </>
          )}

          {(!driveInfo?.connected || !driveInfo.clientMapped) && (
            <StyledDriveRow>
              <input
                type="text"
                placeholder="Optional folder or video name (e.g. 21)"
                value={customSubfolderName}
                onChange={(e) => {
                  setCustomSubfolderName(e.target.value);
                  setDriveMode(e.target.value.trim() ? 'CUSTOM' : 'AUTO');
                }}
              />
            </StyledDriveRow>
          )}

          <StyledPrimaryButton
            type="button"
            disabled={busySave}
            onClick={() => void handleSaveOrRender()}
          >
            {busySave
              ? 'Processing…'
              : selectedHooks.length === 0
                ? `Save ${effectiveSmartName}.mp4 to Drive`
                : `Render ${selectedHooks.length} Variation${selectedHooks.length === 1 ? '' : 's'}${includeOriginalInVariationFolder ? ' + Original' : ''} → Folder ${effectiveSmartName}/`}
          </StyledPrimaryButton>

          {error && <StyledErrorText>{error}</StyledErrorText>}
          {feedback && <StyledSuccessText>{feedback}</StyledSuccessText>}

          {hookProject && hookProject.variations.length > 0 && (
            <StyledStatusBanner>
              {hookProject.variations.map((v) => {
                const isFailed = v.renderStatus === 'FAILED';
                const isDone = v.renderStatus === 'COMPLETED';
                const isBusy =
                  v.renderStatus === 'QUEUED' ||
                  v.renderStatus === 'RENDERING';
                return (
                  <div
                    key={v.id}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      paddingBottom: 4,
                      borderBottom: `1px solid ${themeCssVariables.border.color.light}`,
                    }}
                  >
                    <div
                      style={{
                        alignItems: 'center',
                        display: 'flex',
                        fontSize: 12,
                        gap: 8,
                        justifyContent: 'space-between',
                      }}
                    >
                      <span>
                        <strong>v{v.variationNumber}</strong> ·{' '}
                        {v.hookText.slice(0, 44)}
                      </span>
                      <span
                        style={{
                          alignItems: 'center',
                          display: 'inline-flex',
                          gap: 8,
                        }}
                      >
                        {isDone && v.streamPath && (
                          <a
                            href={studioMediaUrl(v.streamPath)}
                            target="_blank"
                            rel="noreferrer"
                            download={`v${v.variationNumber}.mp4`}
                          >
                            Download
                          </a>
                        )}
                        {v.driveWebUrl ? (
                          <a
                            href={v.driveWebUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Drive ↗
                          </a>
                        ) : (
                          <span
                            style={{
                              color: isFailed
                                ? themeCssVariables.color.red11
                                : themeCssVariables.font.color.tertiary,
                              fontWeight: 600,
                            }}
                          >
                            {isBusy
                              ? `${v.renderStatus}${v.renderProgress > 0 ? ` ${v.renderProgress}%` : '…'}`
                              : v.renderStatus}
                          </span>
                        )}
                      </span>
                    </div>
                    {isFailed && v.renderError && (
                      <span
                        style={{
                          color: themeCssVariables.color.red11,
                          fontSize: 11,
                        }}
                      >
                        {v.renderError}
                      </span>
                    )}
                  </div>
                );
              })}
            </StyledStatusBanner>
          )}
        </StyledPanel>
      </StyledRightColumn>
      </StyledStageGrid>

      {editorOpen && companyId && (
        <DeliveryStudioVideoEditorModal
          companyId={companyId}
          projectId={projectId ?? null}
          initialVideo={selectedVideo}
          availableVideos={videos}
          primaryCtaLabel="Save Edited Cut"
          onSaved={async (savedVideo) => {
            await onRefreshWorkspace();
            if (onSelectVideo) {
              onSelectVideo(savedVideo);
            }
            setEditorOpen(false);
            setFeedback(
              `Saved edited cut "${savedVideo.title}" — ready for text hook variations.`,
            );
          }}
          onClose={() => setEditorOpen(false)}
        />
      )}
    </StyledStageWrapper>
  );
};
