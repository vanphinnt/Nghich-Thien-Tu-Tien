import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crown,
  Flame,
  Globe2,
  Landmark,
  Layers,
  Lock,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import {
  LOCATION_MAP,
  LOCATIONS,
  REALMS,
  WORLD_CONTINENTS,
  WORLD_CONTINENT_MAP,
  WORLD_REGIONS_CLEAN,
  WORLD_REGION_MAP,
} from '../../data/gameData';
import {
  CONTINENT_MAP_REGISTRY,
  type ContinentId,
  WORLD_OVERVIEW_MAP_URL,
  buildContinentDisplayLayout,
  getContinentMapMeta,
} from '../../data/visualRegistry';
import { CONTINENT_PROGRESSION_MAP } from '../../data/worldProgressionConfig';
import { SECRET_REALMS } from '../../data/phase4Data';
import { isSecretRealmDiscovered } from '../../app/application/selectors/worldSelectors';
import {
  getLocationRequiredRealm,
  getLocationUnlockReason,
} from '../../app/application/selectors/worldSelectors';
import type { LocationDef, PlayerState, WorldState } from '../../types/game';

interface Props {
  continentId: string;
  selectedId: string;
  player: PlayerState;
  world: WorldState;
  exploredSet: Set<string>;
  srOpenDays: number;
  srCooldown: number;
  focusedRegionId?: string;
  onFocusRegion?: (regionId: string) => void;
  onSelectContinent: (continentId: string) => void;
  onSelectLocation: (locationId: string) => void;
  onRequestMoveToLocation?: (locationId: string) => void;
}

const WORLD_TRADE_ROUTES: Array<[ContinentId, ContinentId]> = [
  ['chau_dong_lam', 'chau_bac_huyen'],
  ['chau_dong_lam', 'chau_nam_viem'],
  ['chau_dong_lam', 'chau_tay_kim'],
  ['chau_dong_lam', 'chau_thuong_hai'],
  ['chau_bac_huyen', 'chau_tay_kim'],
  ['chau_nam_viem', 'chau_thuong_hai'],
  ['chau_bac_huyen', 'chau_thuong_hai'],
  ['chau_nam_viem', 'chau_tay_kim'],
];

const WORLD_SEA_LABELS: Array<{ label: string; x: number; y: number }> = [
  { label: 'Bắc Minh Băng Hải', x: 71, y: 20 },
  { label: 'Vô Biên Đông Hải', x: 86, y: 76 },
  { label: 'Tây Hoang Kiếm Vực', x: 14, y: 26 },
  { label: 'Trung Châu Linh Tuyền', x: 52, y: 48 },
  { label: 'Nam Hải Xích Triều', x: 24, y: 88 },
];

function getPinKind(loc: LocationDef, hasBoss: boolean, hasOpenRealm: boolean, locked: boolean) {
  if (locked) return 'locked';
  if (hasOpenRealm) return 'secret';
  if (hasBoss) return 'boss';
  if (loc.isForbiddenZone || loc.type === 'cam_dia') return 'forbidden';
  if (loc.isMajorCity || loc.urbanTier === 'dai_thanh' || loc.type === 'thanh_tri' || loc.type === 'phuong_thi') {
    return 'city';
  }
  if (loc.type === 'tong_mon' || loc.type === 'gia_toc') return 'sect';
  return 'default';
}

export const ContinentMapStage: React.FC<Props> = ({
  continentId,
  selectedId,
  player,
  world,
  exploredSet,
  srOpenDays,
  srCooldown,
  focusedRegionId,
  onFocusRegion,
  onSelectContinent,
  onSelectLocation,
  onRequestMoveToLocation,
}) => {
  const [viewMode, setViewMode] = useState<'continent' | 'world'>('continent');
  const [localRegionFocus, setLocalRegionFocus] = useState<string>('all');
  const [imgFailedMap, setImgFailedMap] = useState<Record<string, boolean>>({});
  const [quickInfoId, setQuickInfoId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const activeRegionFocus = focusedRegionId ?? localRegionFocus;
  const setRegionFocus = (next: string) => {
    setLocalRegionFocus(next);
    onFocusRegion?.(next);
  };

  const activeMeta = getContinentMapMeta(continentId);
  const currentImgUrl =
    viewMode === 'world' ? WORLD_OVERVIEW_MAP_URL : activeMeta.mapAssetUrl;
  const imgFailed = Boolean(imgFailedMap[currentImgUrl]);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setQuickInfoId(null);
  }, [activeMeta.id, viewMode]);

  const { pins: continentPins, regionZones } = useMemo(
    () => buildContinentDisplayLayout(LOCATIONS, activeMeta.id),
    [activeMeta.id]
  );

  const pinLookup = useMemo(() => {
    const map = new Map<string, { x: number; y: number; regionKey: string }>();
    for (const p of continentPins) map.set(p.loc.id, { x: p.x, y: p.y, regionKey: p.regionKey });
    return map;
  }, [continentPins]);

  const continentEdges = useMemo(() => {
    const seen = new Set<string>();
    const edges: Array<{
      key: string;
      fromId: string;
      toId: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      sameRegion: boolean;
    }> = [];
    for (const p of continentPins) {
      for (const targetId of p.loc.connectedLocationIds ?? []) {
        const target = pinLookup.get(targetId);
        if (!target) continue;
        const pairKey = p.loc.id < targetId ? `${p.loc.id}__${targetId}` : `${targetId}__${p.loc.id}`;
        if (seen.has(pairKey)) continue;
        seen.add(pairKey);
        edges.push({
          key: pairKey,
          fromId: p.loc.id,
          toId: targetId,
          x1: p.x,
          y1: p.y,
          x2: target.x,
          y2: target.y,
          sameRegion: p.regionKey === target.regionKey,
        });
      }
    }
    return edges;
  }, [continentPins, pinLookup]);

  const continentRegions = useMemo(
    () => WORLD_REGIONS_CLEAN.filter((r) => r.continentId === activeMeta.id),
    [activeMeta.id]
  );

  const visitedSet = useMemo(() => new Set(player.visitedLocations ?? []), [player.visitedLocations]);

  const discoveredOpenRealmByLoc = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const sr of SECRET_REALMS) {
      if (!isSecretRealmDiscovered(player, world, sr.id)) continue;
      const entry = world.secretRealms?.[sr.id];
      if (!entry || entry.openDaysLeft <= 0) continue;
      const arr = map.get(sr.locationId) ?? [];
      arr.push(sr.name);
      map.set(sr.locationId, arr);
    }
    return map;
  }, [player, world]);

  const handleMarkImgFailed = (url: string) => {
    setImgFailedMap((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const handleContinentSwitch = (cid: ContinentId) => {
    onSelectContinent(cid);
    setRegionFocus('all');
    setViewMode('continent');
  };

  const applyZoom = (nextZoom: number) => {
    const clamped = Math.max(1, Math.min(2.5, Math.round(nextZoom * 100) / 100));
    setZoom(clamped);
    if (clamped <= 1.01) {
      setPan({ x: 0, y: 0 });
    } else {
      const limit = (clamped - 1) * 42;
      setPan((prev) => ({
        x: Math.max(-limit, Math.min(limit, prev.x)),
        y: Math.max(-limit, Math.min(limit, prev.y)),
      }));
    }
  };

  const handleFocusRegionToggle = (rid: string) => {
    if (rid === 'all' || rid === activeRegionFocus) {
      setRegionFocus('all');
      applyZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    setRegionFocus(rid);
    const zone = regionZones.find((z) => z.regionId === rid);
    if (zone) {
      const targetZoom = 1.65;
      const limit = (targetZoom - 1) * 42;
      setZoom(targetZoom);
      setPan({
        x: Math.max(-limit, Math.min(limit, (50 - zone.cx) * 0.85)),
        y: Math.max(-limit, Math.min(limit, (50 - zone.cy) * 0.85)),
      });
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode !== 'continent' || zoom <= 1.02) return;
    if ((e.target as HTMLElement).closest('button')) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dxPct = ((e.clientX - dragRef.current.startX) / Math.max(1, rect.width)) * 100;
    const dyPct = ((e.clientY - dragRef.current.startY) / Math.max(1, rect.height)) * 100;
    const limit = (zoom - 1) * 44;
    setPan({
      x: Math.max(-limit, Math.min(limit, dragRef.current.origX + dxPct)),
      y: Math.max(-limit, Math.min(limit, dragRef.current.origY + dyPct)),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const focusedRegionDef =
    activeRegionFocus !== 'all' ? WORLD_REGION_MAP[activeRegionFocus] : undefined;

  return (
    <div className="surface-panel overflow-hidden rounded-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#574534]/50 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h2 className="font-display text-lg font-bold text-[#f2d99b]">
              {viewMode === 'world'
                ? 'Tầng 1 · Toàn Cảnh 5 Đại Châu'
                : focusedRegionDef
                  ? `Tầng 3 · ${focusedRegionDef.name}`
                  : `Tầng 2 · ${activeMeta.label}`}
            </h2>
            {viewMode === 'continent' && !focusedRegionDef && (
              <span className="text-xs text-[#9d8e76]">· {activeMeta.subtitle}</span>
            )}
          </div>
          <p className="text-xs text-[#9d8e76]">
            {viewMode === 'world'
              ? `5 Đại Châu · 25 Khu Vực · ${LOCATIONS.length} Địa Điểm · Đã khám phá ${exploredSet.size}/${LOCATIONS.length}`
              : focusedRegionDef
                ? `${activeMeta.label} · Cảnh giới ${REALMS[focusedRegionDef.minRealm]?.shortName ?? focusedRegionDef.minRealm}–${REALMS[focusedRegionDef.maxRealm]?.shortName ?? focusedRegionDef.maxRealm} · Nhấn khu vực để thu phóng`
                : `${continentPins.length} địa điểm · ${continentRegions.length} khu vực · Huyền Âm Bí Cảnh: ${
                    srOpenDays > 0 ? `Mở (${srOpenDays}d)` : `Đóng (${srCooldown}d)`
                  }`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-lg bg-[#0c0b09]/80 p-1">
            <button
              type="button"
              onClick={() => setViewMode('world')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
                viewMode === 'world'
                  ? 'bg-[#29211a] text-[#f2d99b]'
                  : 'text-[#9d8e76] hover:text-[#ede4d3]'
              }`}
            >
              <Globe2 className="h-3.5 w-3.5" />
              <span>5 châu</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('continent');
                if (activeRegionFocus !== 'all') handleFocusRegionToggle('all');
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
                viewMode === 'continent' && activeRegionFocus === 'all'
                  ? 'bg-[#29211a] text-[#f2d99b]'
                  : 'text-[#9d8e76] hover:text-[#ede4d3]'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>Đại châu</span>
            </button>
            {viewMode === 'continent' && focusedRegionDef && (
              <button
                type="button"
                onClick={() => handleFocusRegionToggle('all')}
                className="inline-flex h-8 items-center gap-1 rounded-md bg-[#29211a] px-2.5 text-xs font-medium text-[#7ee3c7] whitespace-nowrap"
              >
                <Layers className="h-3.5 w-3.5" />
                <span className="max-w-[90px] truncate">{focusedRegionDef.name}</span>
              </button>
            )}
          </div>

          {viewMode === 'continent' && (
            <div className="flex items-center gap-0.5 rounded-lg border border-[#574534]/50 bg-[#0c0b09]/85 p-0.5">
              <button
                type="button"
                onClick={() => applyZoom(zoom - 0.35)}
                disabled={zoom <= 1}
                aria-label="Thu nhỏ bản đồ"
                className="flex h-7 w-7 items-center justify-center rounded text-[#c8ba9f] hover:bg-[#241e18] hover:text-[#f2d99b] disabled:opacity-35"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[34px] text-center text-[10px] font-semibold text-[#ede4d3] font-tabular">
                {zoom.toFixed(1)}×
              </span>
              <button
                type="button"
                onClick={() => applyZoom(zoom + 0.35)}
                disabled={zoom >= 2.5}
                aria-label="Phóng to bản đồ"
                className="flex h-7 w-7 items-center justify-center rounded text-[#c8ba9f] hover:bg-[#241e18] hover:text-[#f2d99b] disabled:opacity-35"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setRegionFocus('all');
                  applyZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                aria-label="Đặt lại góc nhìn"
                title="Đặt lại thu phóng"
                className="flex h-7 w-7 items-center justify-center rounded text-[#c8ba9f] hover:bg-[#241e18] hover:text-[#f2d99b]"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Interactive Map Viewport */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative aspect-[16/9] max-h-[430px] min-h-[260px] w-full overflow-hidden bg-[#0e1014] select-none ${
          viewMode === 'continent' && zoom > 1.02 ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
        style={{ background: activeMeta.fallbackGradient }}
      >
        <div
          className="relative h-full w-full transition-transform duration-200 ease-out will-change-transform"
          style={
            viewMode === 'continent'
              ? {
                  transform: `translate(${pan.x}%, ${pan.y}%) scale(${zoom})`,
                  transformOrigin: '50% 50%',
                }
              : undefined
          }
        >
          {!imgFailed && (
            <img
              key={currentImgUrl}
              src={currentImgUrl}
              alt={
                viewMode === 'world'
                  ? 'Bản đồ toàn cảnh 5 đại châu Nghịch Thiên Tu Tiên'
                  : `Bản đồ ${activeMeta.label}`
              }
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => handleMarkImgFailed(currentImgUrl)}
              className="h-full w-full object-cover opacity-85 transition-opacity duration-200"
            />
          )}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(10,12,16,0.34) 0%, rgba(10,12,16,0.16) 55%, rgba(10,12,16,0.58) 100%)',
            }}
          />

          {/* SVG Connections & Organic Region Zones */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            {viewMode === 'world'
              ? WORLD_TRADE_ROUTES.map(([aId, bId]) => {
                  const a = CONTINENT_MAP_REGISTRY[aId].overviewAnchor;
                  const b = CONTINENT_MAP_REGISTRY[bId].overviewAnchor;
                  const mx = (a.x + b.x) / 2;
                  const my = (a.y + b.y) / 2 - 4;
                  return (
                    <path
                      key={`${aId}-${bId}`}
                      d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
                      fill="none"
                      stroke="rgba(242,217,155,0.28)"
                      strokeWidth="0.32"
                      strokeDasharray="1.2 1.2"
                    />
                  );
                })
              : (
                <>
                  {/* Soft organic region zone ellipses */}
                  {regionZones.map((zone) => {
                    const isFocused = activeRegionFocus === zone.regionId;
                    const dimmed = activeRegionFocus !== 'all' && !isFocused;
                    return (
                      <ellipse
                        key={zone.regionId}
                        cx={zone.cx}
                        cy={zone.cy}
                        rx={zone.rx}
                        ry={zone.ry}
                        transform={`rotate(${zone.tiltDeg} ${zone.cx} ${zone.cy})`}
                        fill={
                          isFocused
                            ? `${activeMeta.accentColor}20`
                            : dimmed
                              ? 'rgba(12,11,9,0.12)'
                              : `${activeMeta.accentColor}0e`
                        }
                        stroke={
                          isFocused
                            ? activeMeta.accentColor
                            : dimmed
                              ? 'rgba(200,186,159,0.08)'
                              : `${activeMeta.accentColor}45`
                        }
                        strokeWidth={isFocused ? '0.42' : '0.24'}
                        strokeDasharray={isFocused ? '1.6 0.9' : '1.1 1.4'}
                      />
                    );
                  })}

                  {/* Inter-location route edges */}
                  {continentEdges.map((edge) => {
                    const isConnectedToSelected =
                      edge.fromId === selectedId || edge.toId === selectedId;
                    const isConnectedToPlayer =
                      edge.fromId === world.locationId || edge.toId === world.locationId;
                    const fromReg = pinLookup.get(edge.fromId)?.regionKey;
                    const toReg = pinLookup.get(edge.toId)?.regionKey;
                    const inFocusedRegion =
                      activeRegionFocus === 'all' ||
                      fromReg === activeRegionFocus ||
                      toReg === activeRegionFocus;
                    const stroke = isConnectedToSelected
                      ? 'rgba(242,217,155,0.82)'
                      : isConnectedToPlayer
                        ? 'rgba(79,209,176,0.72)'
                        : edge.sameRegion
                          ? inFocusedRegion
                            ? 'rgba(200,186,159,0.34)'
                            : 'rgba(200,186,159,0.09)'
                          : inFocusedRegion
                            ? 'rgba(212,168,83,0.2)'
                            : 'rgba(200,186,159,0.06)';
                    return (
                      <line
                        key={edge.key}
                        x1={edge.x1}
                        y1={edge.y1}
                        x2={edge.x2}
                        y2={edge.y2}
                        stroke={stroke}
                        strokeWidth={isConnectedToSelected || isConnectedToPlayer ? '0.38' : '0.2'}
                        strokeDasharray={edge.sameRegion ? undefined : '0.9 0.9'}
                      />
                    );
                  })}
                </>
              )}
          </svg>

          {viewMode === 'world' ? (
            <>
              {/* Subtle geographic sea / central nexus annotations */}
              {WORLD_SEA_LABELS.map((item) => (
                <div
                  key={item.label}
                  style={{ left: `${item.x}%`, top: `${item.y}%` }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 text-[9px] font-medium tracking-wider text-[#c8ba9f]/55 uppercase italic sm:text-[10px]"
                >
                  {item.label}
                </div>
              ))}

              {/* 5 Clickable Continent Emblems on World Overview */}
              {WORLD_CONTINENTS.map((cont) => {
                const meta = getContinentMapMeta(cont.id);
                const prog = CONTINENT_PROGRESSION_MAP[cont.id];
                const isSelectedCont = cont.id === activeMeta.id;
                const locked = player.realmIndex < cont.recommendedRealmMin;
                const playerInCont =
                  LOCATION_MAP[world.locationId]?.continentId === cont.id;
                return (
                  <button
                    key={cont.id}
                    type="button"
                    onClick={() => handleContinentSwitch(meta.id)}
                    style={{
                      left: `${meta.overviewAnchor.x}%`,
                      top: `${meta.overviewAnchor.y}%`,
                    }}
                    className="group absolute -translate-x-1/2 -translate-y-1/2 focus:z-30"
                  >
                    <div
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left transition-transform duration-150 group-hover:scale-105 ${
                        isSelectedCont
                          ? 'border-[#f2d99b] bg-[#1a1510]/95 shadow-lg'
                          : locked
                            ? 'border-[#574534] bg-[#0c0b09]/85 opacity-85'
                            : 'border-[#a87f31]/75 bg-[#12110e]/92'
                      }`}
                    >
                      {locked ? (
                        <Lock className="h-3.5 w-3.5 shrink-0 text-[#df6464]" />
                      ) : (
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: playerInCont ? '#4fd1b0' : cont.accentColor }}
                        />
                      )}
                      <div className="leading-tight">
                        <div className="whitespace-nowrap text-[11px] font-semibold text-[#f4ecdd] sm:text-xs">
                          {cont.name}
                        </div>
                        <div className="whitespace-nowrap text-[9px] text-[#c8ba9f] sm:text-[10px]">
                          {playerInCont
                            ? 'Đang ở đây'
                            : locked
                              ? `Cần ${REALMS[cont.recommendedRealmMin]?.shortName ?? `CG ${cont.recommendedRealmMin}`}`
                              : prog
                                ? `${REALMS[prog.commonRealmMin]?.shortName ?? prog.commonRealmMin}–${REALMS[prog.commonRealmMax]?.shortName ?? prog.commonRealmMax} · ${prog.maxShopManualSummary.split(' (')[0]}`
                                : cont.title}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </>
          ) : (
            <>
              {/* Clickable organic region zone labels */}
              {regionZones.map((zone) => {
                const reg = WORLD_REGION_MAP[zone.regionId];
                if (!reg) return null;
                const isFocused = activeRegionFocus === zone.regionId;
                const dimmed = activeRegionFocus !== 'all' && !isFocused;
                const labelTop = Math.max(4, zone.cy - zone.ry + 1.5);
                return (
                  <button
                    key={`lbl_${zone.regionId}`}
                    type="button"
                    onClick={() => handleFocusRegionToggle(zone.regionId)}
                    style={{ left: `${zone.cx}%`, top: `${labelTop}%` }}
                    className={`absolute z-[6] -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded border px-1.5 py-0.5 text-[9px] font-semibold tracking-wide transition-opacity sm:text-[10px] ${
                      isFocused
                        ? 'border-[#f2d99b]/80 bg-[#1a1510]/95 text-[#f2d99b]'
                        : dimmed
                          ? 'border-transparent bg-[#0c0b09]/45 text-[#9d8e76]/45 hover:opacity-100'
                          : 'border-[#574534]/55 bg-[#0c0b09]/75 text-[#d7cab2] hover:border-[#d4a853] hover:text-[#f2d99b]'
                    }`}
                  >
                    {reg.name}
                  </button>
                );
              })}

              {/* All Locations of Selected Continent with Organic Non-Overlapping Layout */}
              {continentPins.map(({ loc, x, y, regionKey }) => {
                const active = loc.id === selectedId;
                const current = loc.id === world.locationId;
                const locked = Boolean(getLocationUnlockReason(player, world, loc.id));
                const explored = exploredSet.has(loc.id);
                const visited = visitedSet.has(loc.id);
                const hasBoss = Boolean(loc.bossIds && loc.bossIds.length > 0);
                const hasOpenRealm = discoveredOpenRealmByLoc.has(loc.id);
                const kind = getPinKind(loc, hasBoss, hasOpenRealm, locked);
                const inFocus =
                  activeRegionFocus === 'all' || regionKey === activeRegionFocus;
                const showPermanentLabel =
                  active ||
                  current ||
                  hasOpenRealm ||
                  (activeRegionFocus !== 'all' && inFocus) ||
                  (zoom >= 1.45 && (kind === 'city' || kind === 'boss' || kind === 'forbidden')) ||
                  kind === 'city' && Boolean(loc.isMajorCity);

                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => {
                      onSelectLocation(loc.id);
                      setQuickInfoId(loc.id);
                    }}
                    style={{ left: `${x}%`, top: `${y}%` }}
                    className={`group absolute -translate-x-1/2 -translate-y-1/2 transition-opacity focus:z-30 ${
                      active || current ? 'z-20' : 'z-10 hover:z-30'
                    } ${!inFocus && !active && !current ? 'opacity-25 hover:opacity-90' : 'opacity-100'}`}
                    aria-label={loc.name}
                    title={`${loc.name}${explored ? ' (Đã khám phá)' : visited ? ' (Đã tới)' : ' (Chưa khám phá)'}`}
                  >
                    <div
                      className={`flex items-center justify-center rounded-full border-2 transition-transform duration-150 group-hover:scale-125 ${
                        active || current
                          ? 'h-6 w-6 scale-110 sm:h-7 sm:w-7'
                          : kind === 'city' || kind === 'boss' || kind === 'forbidden'
                            ? 'h-5 w-5 sm:h-5 sm:w-5'
                            : 'h-4 w-4 sm:h-[18px] sm:w-[18px]'
                      } ${
                        !explored && !visited && !current && !active ? 'border-dashed opacity-80' : ''
                      } ${
                        current
                          ? 'border-[#4fd1b0] bg-[#144d3e]/95 shadow-[0_0_10px_rgba(79,209,176,0.7)]'
                          : active
                            ? 'border-[#f2d99b] bg-[#2a2115]/95 shadow-[0_0_10px_rgba(242,217,155,0.55)]'
                            : kind === 'locked'
                              ? 'border-[#752727] bg-[#171111]/85 opacity-75'
                              : kind === 'secret'
                                ? 'border-[#7ee3c7] bg-[#10362e]/95 shadow-[0_0_8px_rgba(126,227,199,0.6)]'
                                : kind === 'forbidden'
                                  ? 'border-[#df6464] bg-[#2b1010]/92'
                                  : kind === 'boss'
                                    ? 'border-[#e59a54] bg-[#261910]/92'
                                    : kind === 'city'
                                      ? 'border-[#d4a853] bg-[#201910]/92'
                                      : kind === 'sect'
                                        ? 'border-[#6ea8dc] bg-[#101c28]/90'
                                        : 'border-[#c8ba9f]/70 bg-[#12110e]/85'
                      }`}
                    >
                      {kind === 'locked' ? (
                        <Lock className="h-2.5 w-2.5 text-[#f1a0a0]" />
                      ) : kind === 'secret' ? (
                        <Sparkles className="h-2.5 w-2.5 text-[#7ee3c7]" />
                      ) : kind === 'boss' ? (
                        <Crown className="h-2.5 w-2.5 text-[#f2c078]" />
                      ) : kind === 'forbidden' ? (
                        <Flame className="h-2.5 w-2.5 text-[#f1a0a0]" />
                      ) : kind === 'city' ? (
                        <Landmark className="h-2.5 w-2.5 text-[#f2d99b]" />
                      ) : kind === 'sect' ? (
                        <Shield className="h-2.5 w-2.5 text-[#8cc2f2]" />
                      ) : (
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{
                            backgroundColor: current
                              ? '#4fd1b0'
                              : explored
                                ? loc.accentColor || activeMeta.accentColor
                                : '#8f8370',
                          }}
                        />
                      )}
                    </div>

                    <div
                      className={`pointer-events-none absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded px-1.5 py-0.5 text-[9px] font-medium shadow sm:text-[10px] ${
                        showPermanentLabel ? 'hidden sm:block' : 'hidden group-hover:block'
                      } ${
                        current
                          ? 'bg-[#144d3e]/95 text-[#7ee3c7]'
                          : active
                            ? 'bg-[#13110e]/95 text-[#f2d99b]'
                            : kind === 'forbidden'
                              ? 'bg-[#2b1010]/90 text-[#f1a0a0]'
                              : kind === 'secret'
                                ? 'bg-[#10362e]/95 text-[#7ee3c7]'
                                : 'bg-[#0c0b09]/92 text-[#ede4d3]'
                      }`}
                    >
                      {loc.name}
                    </div>
                  </button>
                );
              })}
            </>
          )}
        </div>

        {/* On-Map Location Quick-Info Card (unscaled outside transform wrapper) */}
        {viewMode === 'continent' && quickInfoId && (() => {
          const qLoc = LOCATION_MAP[quickInfoId];
          if (!qLoc) return null;
          const qCont = qLoc.continentId ? WORLD_CONTINENT_MAP[qLoc.continentId] : undefined;
          const qReg = qLoc.regionId ? WORLD_REGION_MAP[qLoc.regionId] : undefined;
          const qLockReason = getLocationUnlockReason(player, world, qLoc.id);
          const qReqRealm = getLocationRequiredRealm(qLoc);
          const qHere = qLoc.id === world.locationId;
          const qExplored = exploredSet.has(qLoc.id);
          const qVisited = visitedSet.has(qLoc.id);
          return (
            <div className="absolute right-2.5 top-2.5 z-40 w-[min(310px,calc(100%-20px))] rounded-xl border border-[#d4a853]/70 bg-[#12100d]/95 p-3 text-xs shadow-2xl backdrop-blur-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-display text-sm font-bold text-[#f2d99b]">{qLoc.name}</div>
                  <div className="mt-0.5 text-[10px] text-[#9d8e76]">
                    {qCont?.name ?? ''} {qReg ? `· ${qReg.name}` : ''} ·{' '}
                    {qHere ? 'Đang ở đây' : qExplored ? 'Đã khám phá' : qVisited ? 'Đã tới' : 'Chưa khám phá'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickInfoId(null)}
                  aria-label="Đóng thẻ địa điểm"
                  className="rounded p-0.5 text-[#9d8e76] hover:bg-[#241e18] hover:text-[#ede4d3]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-[#c8ba9f]">
                {qLoc.description}
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[10px] font-tabular">
                <span className={player.realmIndex < qReqRealm ? 'text-[#df6464]' : 'text-[#4fd1b0]'}>
                  Yêu cầu: {REALMS[qReqRealm]?.name ?? `Cảnh giới ${qReqRealm}`}
                </span>
                <span className={qLockReason ? 'text-[#df6464]' : qHere ? 'text-[#4fd1b0]' : 'text-[#7ee3c7]'}>
                  {qHere ? 'Đang ở đây' : qLockReason ? 'Đang khóa' : 'Có thể tiếp cận'}
                </span>
              </div>
              {qLockReason && (
                <div className="mt-1 text-[10px] text-[#df6464]">{qLockReason}</div>
              )}
              {discoveredOpenRealmByLoc.has(qLoc.id) && (
                <div className="mt-1 text-[10px] font-semibold text-[#4fd1b0]">
                  Bí cảnh đang mở: {discoveredOpenRealmByLoc.get(qLoc.id)!.join(', ')}
                </div>
              )}
              <button
                type="button"
                disabled={qHere || Boolean(qLockReason)}
                onClick={() => {
                  setQuickInfoId(null);
                  if (onRequestMoveToLocation) {
                    onRequestMoveToLocation(qLoc.id);
                  } else {
                    onSelectLocation(qLoc.id);
                  }
                }}
                className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#d4a853] px-3 text-[11px] font-bold uppercase tracking-wide text-[#0c0b09] hover:bg-[#e8c474] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Navigation className="h-3.5 w-3.5" />
                <span>{qHere ? 'ĐANG Ở ĐỊA ĐIỂM NÀY' : 'DI CHUYỂN ĐẾN ĐÂY'}</span>
              </button>
            </div>
          );
        })()}

        {/* Clear Icon Hierarchy Legend */}
        <div className="pointer-events-none absolute bottom-2 left-2.5 right-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 rounded bg-[#0c0b09]/82 px-2 py-1 text-[9px] text-[#c8ba9f] sm:right-auto sm:text-[10px]">
          <span className="text-[#4fd1b0]">● Hiện tại</span>
          <span className="text-[#f2d99b]">◆ Thành trì</span>
          <span className="text-[#8cc2f2]">◇ Tông môn</span>
          <span className="text-[#f2c078]">♛ Boss</span>
          <span className="text-[#f1a0a0]">♨ Cấm địa</span>
          <span className="text-[#7ee3c7]">✦ Bí cảnh</span>
          <span className="text-[#9d8e76]">◌ Chưa khám</span>
        </div>
      </div>

      {/* Quick Continent Selector Strip synced with map */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-t border-[#574534]/40 bg-[#12100d] px-3 py-2 sm:px-4">
        {WORLD_CONTINENTS.map((cont) => {
          const active = viewMode === 'continent' && cont.id === activeMeta.id;
          const locked = player.realmIndex < cont.recommendedRealmMin;
          const contMeta = CONTINENT_MAP_REGISTRY[cont.id as ContinentId];
          const realmRange = `${REALMS[cont.recommendedRealmMin]?.shortName ?? cont.recommendedRealmMin}–${REALMS[cont.recommendedRealmMax]?.shortName ?? cont.recommendedRealmMax}`;
          return (
            <button
              key={cont.id}
              type="button"
              onClick={() => handleContinentSwitch(contMeta.id)}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-left transition-colors ${
                active
                  ? 'border-[#d4a853] bg-[#d4a853]/15 text-[#f2d99b]'
                  : locked
                    ? 'border-[#574534]/35 bg-[#0c0b09]/60 text-[#9d8e76] hover:border-[#752727]'
                    : 'border-[#574534]/50 bg-[#0c0b09] text-[#c8ba9f] hover:border-[#a87f31]'
              }`}
            >
              <div className="flex items-center gap-1 whitespace-nowrap text-xs font-semibold">
                {locked && <Lock className="h-3 w-3 text-[#df6464]" />}
                <span>{cont.name}</span>
              </div>
              <div className={`text-[10px] ${locked ? 'text-[#df6464]' : 'text-[#9d8e76]'}`}>
                {locked
                  ? `Cần ${REALMS[cont.recommendedRealmMin]?.name ?? cont.recommendedRealmMin}`
                  : realmRange}
              </div>
            </button>
          );
        })}
      </div>

      {/* Tầng 3 Region Quick Focus Bar */}
      {viewMode === 'continent' && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-[#574534]/30 bg-[#0e0c0a] px-3 py-1.5 sm:px-4">
          <span className="shrink-0 text-[10px] font-medium text-[#9d8e76]">Khu vực:</span>
          <button
            type="button"
            onClick={() => handleFocusRegionToggle('all')}
            className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
              activeRegionFocus === 'all'
                ? 'border-[#d4a853] bg-[#d4a853]/15 text-[#f2d99b]'
                : 'border-[#574534]/40 text-[#9d8e76] hover:text-[#ede4d3]'
            }`}
          >
            Toàn châu
          </button>
          {continentRegions.map((reg) => {
            const focused = activeRegionFocus === reg.id;
            return (
              <button
                key={reg.id}
                type="button"
                onClick={() => handleFocusRegionToggle(reg.id)}
                className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                  focused
                    ? 'border-[#4fd1b0] bg-[#144d3e]/40 text-[#7ee3c7]'
                    : 'border-[#574534]/40 text-[#c8ba9f] hover:border-[#a87f31]'
                }`}
              >
                {reg.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
