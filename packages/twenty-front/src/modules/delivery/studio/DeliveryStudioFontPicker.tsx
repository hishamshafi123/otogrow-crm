import { useMutation, useQuery } from '@apollo/client/react';
import { styled } from '@linaria/react';
import { useStore } from 'jotai';
import { useEffect, useMemo, useRef, useState } from 'react';
import { themeCssVariables } from 'twenty-ui/theme-constants';
import {
  ARCHIVE_DELIVERY_STUDIO_FONT,
  GET_DELIVERY_STUDIO_FONTS,
  INSTALL_DELIVERY_STUDIO_GOOGLE_FONT,
  SET_DEFAULT_DELIVERY_STUDIO_FONT,
} from '@/delivery/studio/delivery-studio.graphql';
import {
  type StudioFontDTO,
  type StudioFontsCatalogResponseDTO,
  studioMediaUrl,
} from '@/delivery/studio/delivery-studio.types';
import { uploadStudioMultipart } from '@/delivery/studio/studio-upload';

const StyledWrap = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const StyledTrigger = styled.button`
  align-items: center;
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 8px;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: flex;
  font-size: 12.5px;
  justify-content: space-between;
  padding: 7px 10px;
  text-align: left;
  width: 100%;

  &:hover {
    border-color: ${themeCssVariables.color.iris8};
  }
`;

const StyledBrowserBox = styled.div`
  background: ${themeCssVariables.background.primary};
  border: 1px solid ${themeCssVariables.border.color.medium};
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
`;

const StyledTopControls = styled.div`
  display: flex;
  gap: 6px;

  input {
    background: ${themeCssVariables.background.secondary};
    border: 1px solid ${themeCssVariables.border.color.medium};
    border-radius: 7px;
    color: ${themeCssVariables.font.color.primary};
    flex: 1;
    font-size: 12px;
    padding: 6px 9px;
  }
`;

const StyledSmallBtn = styled.button<{ primary?: boolean; danger?: boolean }>`
  background: ${({ primary, danger }) =>
    primary
      ? themeCssVariables.color.iris9
      : danger
        ? themeCssVariables.color.transparent.red3
        : themeCssVariables.background.secondary};
  border: 1px solid
    ${({ primary, danger }) =>
      primary
        ? themeCssVariables.color.iris9
        : danger
          ? themeCssVariables.color.transparent.red6
          : themeCssVariables.border.color.medium};
  border-radius: 7px;
  color: ${({ primary, danger }) =>
    primary
      ? '#fff'
      : danger
        ? themeCssVariables.color.red11
        : themeCssVariables.font.color.primary};
  cursor: pointer;
  font-size: 11px;
  font-weight: 600;
  padding: 4px 8px;
  white-space: nowrap;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
`;

const StyledTabRow = styled.div`
  display: flex;
  gap: 4px;
`;

const StyledTabBtn = styled.button<{ active: boolean }>`
  background: ${({ active }) =>
    active
      ? themeCssVariables.color.transparent.iris3
      : themeCssVariables.background.secondary};
  border: 1px solid
    ${({ active }) =>
      active
        ? themeCssVariables.color.iris7
        : themeCssVariables.border.color.light};
  border-radius: 999px;
  color: ${({ active }) =>
    active
      ? themeCssVariables.color.iris11
      : themeCssVariables.font.color.secondary};
  cursor: pointer;
  font-size: 11px;
  font-weight: 600;
  padding: 3px 9px;
`;

const StyledList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-height: 210px;
  overflow-y: auto;
  padding-right: 2px;
`;

const StyledFontRow = styled.div<{ selected?: boolean }>`
  align-items: center;
  background: ${({ selected }) =>
    selected
      ? themeCssVariables.color.transparent.iris3
      : themeCssVariables.background.secondary};
  border: 1px solid
    ${({ selected }) =>
      selected
        ? themeCssVariables.color.iris7
        : themeCssVariables.border.color.light};
  border-radius: 8px;
  display: flex;
  gap: 8px;
  justify-content: space-between;
  padding: 6px 9px;
`;

const StyledFontInfo = styled.button`
  background: transparent;
  border: none;
  color: ${themeCssVariables.font.color.primary};
  cursor: pointer;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  padding: 0;
  text-align: left;

  strong {
    font-size: 13px;
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: ${themeCssVariables.font.color.tertiary};
    font-size: 10.5px;
  }
`;

const SYSTEM_PRESET_FONTS = [
  { family: 'Inter', stack: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif", tag: 'Built-in' },
  { family: 'Helvetica Neue', stack: "'Helvetica Neue', Arial, sans-serif", tag: 'System' },
  { family: 'Georgia', stack: "Georgia, 'Times New Roman', serif", tag: 'System Serif' },
];

const loadedCssLinks = new Set<string>();
const loadedCustomFontFaces = new Set<string>();

export const ensureStudioFontLoaded = async (font: {
  family: string;
  googleCssUrl?: string | null;
  fontFileUrl?: string | null;
}) => {
  if (typeof document === 'undefined') return;
  if (font.googleCssUrl && !loadedCssLinks.has(font.googleCssUrl)) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = font.googleCssUrl;
    document.head.appendChild(link);
    loadedCssLinks.add(font.googleCssUrl);
  }
  if (
    font.fontFileUrl &&
    typeof FontFace !== 'undefined' &&
    !loadedCustomFontFaces.has(font.fontFileUrl)
  ) {
    try {
      const fullUrl = studioMediaUrl(font.fontFileUrl);
      const face = new FontFace(font.family, `url("${fullUrl}")`);
      const loaded = await face.load();
      document.fonts.add(loaded);
      loadedCustomFontFaces.add(font.fontFileUrl);
    } catch {
      // Fallback to CSS link if binary FontFace fails
    }
  }
};

const formatFontStack = (family: string, category?: string): string => {
  const clean = family.replace(/['"]/g, '').trim();
  const fallback =
    category === 'serif'
      ? 'Georgia, serif'
      : category === 'monospace'
        ? 'monospace'
        : '-apple-system, BlinkMacSystemFont, sans-serif';
  return `'${clean}', ${fallback}`;
};

type Props = {
  value: string;
  onChange: (fontStack: string, fontFamilyName: string) => void;
};

export const DeliveryStudioFontPicker = ({ value, onChange }: Props) => {
  const store = useStore();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'INSTALLED' | 'BROWSE'>('INSTALLED');
  const [search, setSearch] = useState('');
  const [busyFamily, setBusyFamily] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data, refetch } = useQuery<{
    deliveryStudioFonts?: StudioFontsCatalogResponseDTO;
  }>(GET_DELIVERY_STUDIO_FONTS, {
    fetchPolicy: 'cache-and-network',
  });

  const [installGoogleFont] = useMutation<{
    installDeliveryStudioGoogleFont?: StudioFontDTO;
  }>(INSTALL_DELIVERY_STUDIO_GOOGLE_FONT);
  const [setDefaultFont] = useMutation(SET_DEFAULT_DELIVERY_STUDIO_FONT);
  const [archiveFont] = useMutation(ARCHIVE_DELIVERY_STUDIO_FONT);

  const installed = data?.deliveryStudioFonts?.installed ?? [];
  const catalog = data?.deliveryStudioFonts?.catalog ?? [];

  // Preload all installed workspace fonts so canvas & preview render accurately immediately
  useEffect(() => {
    for (const f of installed) {
      void ensureStudioFontLoaded(f);
    }
  }, [installed]);

  // Preload visible catalog fonts when browsing so users can see real font previews
  useEffect(() => {
    if (!open || tab !== 'BROWSE') return;
    const visible = catalog.slice(0, 18);
    for (const c of visible) {
      void ensureStudioFontLoaded({
        family: c.family,
        googleCssUrl: c.googleCssUrl,
      });
    }
  }, [open, tab, catalog]);

  const currentPrimaryName = useMemo(() => {
    const first = (value || 'Inter').split(',')[0] ?? 'Inter';
    return first.replace(/['"]/g, '').trim() || 'Inter';
  }, [value]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (c) =>
        c.family.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.popularFor.toLowerCase().includes(q),
    );
  }, [catalog, search]);

  const exactCatalogMatch = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return catalog.some((c) => c.family.toLowerCase() === q);
  }, [catalog, search]);

  const handleInstallAndUse = async (
    family: string,
    category?: string,
    setAsDefault = false,
  ) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusyFamily(family);
    try {
      const res = await installGoogleFont({
        variables: { input: { family, category, setAsDefault } },
      });
      const font = res.data?.installDeliveryStudioGoogleFont;
      if (font) {
        await ensureStudioFontLoaded(font);
        onChange(formatFontStack(font.family, font.category), font.family);
        setStatusMsg(`Installed & applied "${font.displayName}".`);
      }
      await refetch();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to install Google Font.',
      );
    } finally {
      setBusyFamily(null);
    }
  };

  const handleUploadCustom = async (file: File) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const uploaded = await uploadStudioMultipart<StudioFontDTO>({
        store,
        endpointPath: '/portal/delivery-studio/fonts/upload',
        formData,
      });
      if (uploaded) {
        await ensureStudioFontLoaded(uploaded);
        onChange(
          formatFontStack(uploaded.family, uploaded.category),
          uploaded.family,
        );
        setStatusMsg(`Uploaded & applied "${uploaded.displayName}".`);
      }
      await refetch();
      setTab('INSTALLED');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to upload custom font.',
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSetDefault = async (font: StudioFontDTO) => {
    setErrorMsg(null);
    try {
      await setDefaultFont({ variables: { fontId: font.id } });
      await ensureStudioFontLoaded(font);
      onChange(formatFontStack(font.family, font.category), font.family);
      setStatusMsg(`Set "${font.displayName}" as workspace default.`);
      await refetch();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not set default.');
    }
  };

  const handleDeleteFont = async (font: StudioFontDTO) => {
    setErrorMsg(null);
    try {
      await archiveFont({ variables: { fontId: font.id } });
      setStatusMsg(`Removed "${font.displayName}".`);
      await refetch();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not remove font.');
    }
  };

  return (
    <StyledWrap>
      <StyledTrigger type="button" onClick={() => setOpen((prev) => !prev)}>
        <span style={{ fontFamily: value, fontWeight: 700 }}>
          {currentPrimaryName}
        </span>
        <span
          style={{
            color: themeCssVariables.font.color.tertiary,
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          {open ? 'Close fonts ▲' : 'Browse / Upload font ▼'}
        </span>
      </StyledTrigger>

      {open && (
        <StyledBrowserBox>
          <StyledTopControls>
            <input
              type="text"
              placeholder="Search Google Fonts or type any font name…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                if (e.target.value.trim() && tab !== 'BROWSE') {
                  setTab('BROWSE');
                }
              }}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept=".ttf,.otf,.woff2,.woff"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadCustom(file);
                e.target.value = '';
              }}
            />
            <StyledSmallBtn
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? 'Uploading…' : '+ Upload TTF/OTF'}
            </StyledSmallBtn>
          </StyledTopControls>

          <StyledTabRow>
            <StyledTabBtn
              type="button"
              active={tab === 'INSTALLED'}
              onClick={() => setTab('INSTALLED')}
            >
              Installed ({installed.length + SYSTEM_PRESET_FONTS.length})
            </StyledTabBtn>
            <StyledTabBtn
              type="button"
              active={tab === 'BROWSE'}
              onClick={() => setTab('BROWSE')}
            >
              Google Fonts Library ({catalog.length}+)
            </StyledTabBtn>
          </StyledTabRow>

          {errorMsg && (
            <div style={{ color: themeCssVariables.color.red11, fontSize: 11 }}>
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div
              style={{
                color: themeCssVariables.color.turquoise11,
                fontSize: 11,
              }}
            >
              {statusMsg}
            </div>
          )}

          {tab === 'INSTALLED' ? (
            <StyledList>
              {installed.map((font) => {
                const isSelected =
                  currentPrimaryName.toLowerCase() ===
                  font.family.toLowerCase();
                return (
                  <StyledFontRow key={font.id} selected={isSelected}>
                    <StyledFontInfo
                      type="button"
                      onClick={() => {
                        void ensureStudioFontLoaded(font);
                        onChange(
                          formatFontStack(font.family, font.category),
                          font.family,
                        );
                      }}
                    >
                      <strong
                        style={{
                          fontFamily: formatFontStack(
                            font.family,
                            font.category,
                          ),
                        }}
                      >
                        {font.displayName}
                      </strong>
                      <small>
                        {font.source === 'UPLOADED'
                          ? 'Uploaded custom font'
                          : 'Google Font'}
                        {font.isDefault ? ' · Default' : ''}
                      </small>
                    </StyledFontInfo>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {!font.isDefault && (
                        <StyledSmallBtn
                          type="button"
                          onClick={() => void handleSetDefault(font)}
                        >
                          Default
                        </StyledSmallBtn>
                      )}
                      <StyledSmallBtn
                        type="button"
                        danger
                        onClick={() => void handleDeleteFont(font)}
                      >
                        ×
                      </StyledSmallBtn>
                    </div>
                  </StyledFontRow>
                );
              })}

              {SYSTEM_PRESET_FONTS.map((sys) => {
                const isSelected =
                  currentPrimaryName.toLowerCase() ===
                  sys.family.toLowerCase();
                return (
                  <StyledFontRow key={sys.family} selected={isSelected}>
                    <StyledFontInfo
                      type="button"
                      onClick={() => onChange(sys.stack, sys.family)}
                    >
                      <strong style={{ fontFamily: sys.stack }}>
                        {sys.family}
                      </strong>
                      <small>{sys.tag}</small>
                    </StyledFontInfo>
                  </StyledFontRow>
                );
              })}
            </StyledList>
          ) : (
            <StyledList>
              {search.trim().length >= 2 && !exactCatalogMatch && (
                <StyledFontRow>
                  <StyledFontInfo
                    type="button"
                    onClick={() => void handleInstallAndUse(search.trim())}
                  >
                    <strong>Download "{search.trim()}" from Google Fonts</strong>
                    <small>Install any Google Font family by exact name</small>
                  </StyledFontInfo>
                  <StyledSmallBtn
                    type="button"
                    primary
                    disabled={busyFamily !== null}
                    onClick={() => void handleInstallAndUse(search.trim())}
                  >
                    {busyFamily === search.trim() ? 'Installing…' : 'Install'}
                  </StyledSmallBtn>
                </StyledFontRow>
              )}
              {filteredCatalog.map((entry) => {
                const isSelected =
                  currentPrimaryName.toLowerCase() ===
                  entry.family.toLowerCase();
                return (
                  <StyledFontRow key={entry.family} selected={isSelected}>
                    <StyledFontInfo
                      type="button"
                      onClick={() => {
                        void ensureStudioFontLoaded({
                          family: entry.family,
                          googleCssUrl: entry.googleCssUrl,
                        });
                        if (entry.installed) {
                          onChange(
                            formatFontStack(entry.family, entry.category),
                            entry.family,
                          );
                        } else {
                          void handleInstallAndUse(
                            entry.family,
                            entry.category,
                          );
                        }
                      }}
                    >
                      <strong
                        style={{
                          fontFamily: formatFontStack(
                            entry.family,
                            entry.category,
                          ),
                        }}
                      >
                        {entry.family}
                      </strong>
                      <small>
                        {entry.category} · {entry.popularFor}
                      </small>
                    </StyledFontInfo>
                    <StyledSmallBtn
                      type="button"
                      primary={!entry.installed}
                      disabled={busyFamily === entry.family}
                      onClick={() =>
                        entry.installed
                          ? onChange(
                              formatFontStack(entry.family, entry.category),
                              entry.family,
                            )
                          : void handleInstallAndUse(
                              entry.family,
                              entry.category,
                            )
                      }
                    >
                      {busyFamily === entry.family
                        ? 'Installing…'
                        : entry.installed
                          ? 'Use'
                          : 'Install'}
                    </StyledSmallBtn>
                  </StyledFontRow>
                );
              })}
            </StyledList>
          )}
        </StyledBrowserBox>
      )}
    </StyledWrap>
  );
};
