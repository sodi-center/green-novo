import {
  IonButton, IonButtons, IonContent, IonHeader, IonPage, IonSpinner, IonToolbar, useIonViewWillEnter, useIonViewWillLeave,
} from "@ionic/react";
import { useQuery } from "@tanstack/react-query";
import type { FeatureCollection, Point } from "geojson";
import { leafOutline } from "ionicons/icons";
import {
  type GeoJSONSource, type MapLayerMouseEvent, type MapMouseEvent, type MapSourceDataEvent, type MapStyleDataEvent, LngLatBounds, type MapLibreMap, Marker, Popup,
} from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Link, useNavigate } from "react-router-dom";

import type { PublicMapPlant } from "../../../shared/api/types";
import { EmptyState } from "../../../shared/components/EmptyState";
import { MapView } from "../../../shared/components/MapView";
import { SectionTitle } from "../../../shared/components/SectionTitle";
import { fetchPublicMap, hasValidCoordinates, publicStatusColor } from "../publicApi";
import { PublicPlantError, PublicPlantStatus } from "../publicPresentation";
import "../public-map.css";

/** Свойства фичи GeoJSON: из них собирается содержимое попапа. */
interface PlantPinProperties {
  name: string;
  species: string;
  school: string;
  /** Валидированный цвет маркера (publicStatusColor) для paint ["get", "color"]. */
  color: string;
  /** Индекс статуса в каталоге карты — для clusterProperties-агрегации. */
  statusIndex: number;
  statusName: string;
  statusColor: string;
  url: string;
}

/** Статус каталога карты и ключ его счётчика в clusterProperties. */
interface StatusDef {
  key: string;
  name: string;
  /** Валидированный цвет — им красятся сектора диаграммы и точки. */
  color: string;
  countProp: string;
}

/** Состояние нативных слоёв и DOM-маркеров кластеров, живущих вне React-дерева. */
interface ClusterRuntime {
  map: MapLibreMap;
  /** Статусы вшиваются в clusterProperties при создании источника — смена состава требует пересоздания. */
  signature: string;
  statusDefs: StatusDef[];
  /** Кеш donut-маркеров по cluster_id (как в reference-примере MapLibre). */
  markers: Map<number, Marker>;
  markersOnScreen: Map<number, Marker>;
  onPointClick: (event: MapLayerMouseEvent) => void;
  onMapClick: (event: MapMouseEvent) => void;
  onEnter: () => void;
  onLeave: () => void;
  onMove: () => void;
  onMoveEnd: () => void;
  onData: (event: MapSourceDataEvent | MapStyleDataEvent) => void;
}

const PLANTS_SOURCE = "plants";
const PLANTS_LAYER = "plants-points";
// Невидимый интерактивный слой: видимая точка остаётся компактной,
// а hit-area соответствует мобильному минимуму 44×44 CSS px.
const PLANTS_HIT_LAYER = "plants-points-hit";
const PLANT_HIT_RADIUS_PX = 22;

/** Ключ группы статуса — тот же, что в легенде: имя + валидированный цвет. */
function statusGroupKey(plant: Pick<PublicMapPlant, "status">): string {
  return `${plant.status.name}:${publicStatusColor(plant.status.color)}`;
}

/**
 * SVG donut-диаграмма кластера: сектора — доли статусов в их цветах,
 * в центре на белом круге — общее число растений. Геометрия секторов
 * повторяет reference-пример MapLibre «HTML clusters with custom properties».
 */
function createClusterDonutElement(counts: number[], colors: string[]): HTMLElement {
  const offsets: number[] = [];
  let total = 0;
  for (const count of counts) {
    offsets.push(total);
    total += count;
  }
  const fontSize = total >= 1000 ? 18 : total >= 100 ? 15 : total >= 10 ? 13 : 12;
  const radius = total >= 1000 ? 40 : total >= 100 ? 30 : total >= 10 ? 22 : 16;
  const radiusInner = Math.round(radius * 0.6);
  const diameter = radius * 2;

  const segment = (start: number, end: number, color: string): string => {
    // Полный круг ломает arc-команду — чуть уменьшаем конец, как в reference.
    const fixedEnd = end - start === 1 ? end - 0.00001 : end;
    const a0 = 2 * Math.PI * (start - 0.25);
    const a1 = 2 * Math.PI * (fixedEnd - 0.25);
    const x0 = Math.cos(a0);
    const y0 = Math.sin(a0);
    const x1 = Math.cos(a1);
    const y1 = Math.sin(a1);
    const largeArc = fixedEnd - start > 0.5 ? 1 : 0;
    return `<path d="M ${radius + radiusInner * x0} ${radius + radiusInner * y0}`
      + ` L ${radius + radius * x0} ${radius + radius * y0}`
      + ` A ${radius} ${radius} 0 ${largeArc} 1 ${radius + radius * x1} ${radius + radius * y1}`
      + ` L ${radius + radiusInner * x1} ${radius + radiusInner * y1}`
      + ` A ${radiusInner} ${radiusInner} 0 ${largeArc} 0 ${radius + radiusInner * x0} ${radius + radiusInner * y0}`
      + `" fill="${color}" />`;
  };

  const parts: string[] = [];
  for (let i = 0; i < counts.length; i += 1) {
    if (counts[i] === 0) continue;
    parts.push(segment(offsets[i] / total, (offsets[i] + counts[i]) / total, colors[i]));
  }
  const svg = `<svg width="${diameter}" height="${diameter}" viewBox="0 0 ${diameter} ${diameter}"`
    + ` text-anchor="middle" style="font: ${fontSize}px sans-serif; display: block">`
    + parts.join("")
    + `<circle cx="${radius}" cy="${radius}" r="${radiusInner}" fill="white" />`
    + `<text dominant-baseline="central" transform="translate(${radius}, ${radius})"`
    + ` fill="#243b33" font-weight="600">${total}</text></svg>`;

  const element = document.createElement("div");
  element.className = "public-map-cluster";
  element.innerHTML = svg;
  return element;
}

function PlantPopupCard({ properties, onOpen }: { properties: PlantPinProperties; onOpen: () => void }) {
  // Весь попап — большая ссылка: на телефоне не нужно целиться в маленький текст.
  return <a className="public-plant-popup" href={properties.url} onClick={(event) => { event.preventDefault(); onOpen(); }}>
    <strong>{properties.name}</strong>
    <p>{properties.species}</p>
    <p>{properties.school}</p>
    <PublicPlantStatus status={{ name: properties.statusName, color: properties.statusColor }} />
    <span className="public-plant-popup-cta">Открыть карточку</span>
  </a>;
}

export function PublicMapPage() {
  const [tileError, setTileError] = useState(false);
  const [mapVersion, setMapVersion] = useState(0);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const popupRef = useRef<{ popup: Popup; root: Root; url: string } | null>(null);
  // Источник/слои/маркеры живут вне React-дерева; рантайм-реестр нужен, чтобы
  // обновлять данные источника и снимать обработчики при пересоздании.
  const clusterRuntimeRef = useRef<ClusterRuntime | null>(null);
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ["public", "plants", "map"],
    queryFn: ({ signal }) => fetchPublicMap(signal),
    networkMode: "always", retry: false,
  });
  useIonViewWillEnter(() => { void query.refetch(); }, [query.refetch]);
  useIonViewWillLeave(() => { popupRef.current?.popup.remove(); });
  // useMemo важен: без него массив пересоздаётся на каждый рендер, и эффект карты
  // лишний раз дёргает fitBounds даже без изменения данных.
  const plants = useMemo(() => query.data?.filter(hasValidCoordinates) ?? [], [query.data]);
  const hiddenCount = (query.data?.length ?? 0) - plants.length;
  const statuses = [...new Map(plants.map((plant) => [
    `${plant.status.name}:${publicStatusColor(plant.status.color)}`, plant.status,
  ])).values()];

  // Кластеризация — общая для всех статусов: состав кластера виден по секторам
  // donut-диаграммы, поэтому точки разных статусов объединяются, но доли
  // здоровых/требующих ухода/замены читаются на любом зуме и не скрывают друг
  // друга (в отличие от раздельных кластеров, где совпадающие круги перекрывались).
  // Сама агрегация выполняется в worker'е MapLibre, поэтому сотни точек
  // не превращаются в сотни DOM-маркеров и не блокируют UI-поток.
  useEffect(() => {
    if (!map) return;

    // Каталог статусов из данных. Сортировка ключа — детерминированный порядок
    // секторов диаграммы и индексов в clusterProperties.
    const defByKey = new Map<string, StatusDef>();
    for (const plant of plants) {
      const key = statusGroupKey(plant);
      if (!defByKey.has(key)) {
        defByKey.set(key, {
          key,
          name: plant.status.name,
          color: publicStatusColor(plant.status.color),
          countProp: `statusCount${defByKey.size}`,
        });
      }
    }
    const statusDefs = [...defByKey.values()].sort((a, b) => a.key.localeCompare(b.key))
      .map((def, index) => ({ ...def, countProp: `statusCount${index}` }));
    const indexByKey = new Map(statusDefs.map((def, index) => [def.key, index]));
    const signature = statusDefs.map((def) => def.key).join("|");

    const collection: FeatureCollection<Point, PlantPinProperties> = {
      type: "FeatureCollection",
      features: plants.map((plant) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [plant.longitude, plant.latitude] },
        properties: {
          name: plant.name,
          species: plant.species?.name ?? "Вид не подтверждён",
          school: plant.school.name,
          // Цвет маркера для paint-выражения ["get", "color"] одиночной точки.
          color: publicStatusColor(plant.status.color),
          statusIndex: indexByKey.get(statusGroupKey(plant)) ?? 0,
          statusName: plant.status.name,
          statusColor: plant.status.color,
          url: `/public/plants/${plant.id}`,
        },
      })),
    };

    // Реестр привязан к инстансу карты: после пересоздания MapView (retry
    // тайлов) старые source/layer не существуют — рантайм просто выбрасывается.
    if (clusterRuntimeRef.current?.map !== map) clusterRuntimeRef.current = null;

    const teardownRuntime = (runtime: ClusterRuntime) => {
      runtime.map.off("click", PLANTS_HIT_LAYER, runtime.onPointClick);
      runtime.map.off("click", runtime.onMapClick);
      runtime.map.off("mouseenter", PLANTS_HIT_LAYER, runtime.onEnter);
      runtime.map.off("mouseleave", PLANTS_HIT_LAYER, runtime.onLeave);
      runtime.map.off("move", runtime.onMove);
      runtime.map.off("moveend", runtime.onMoveEnd);
      runtime.map.off("data", runtime.onData);
      for (const marker of runtime.markers.values()) marker.remove();
      if (runtime.map.getLayer(PLANTS_HIT_LAYER)) runtime.map.removeLayer(PLANTS_HIT_LAYER);
      if (runtime.map.getLayer(PLANTS_LAYER)) runtime.map.removeLayer(PLANTS_LAYER);
      if (runtime.map.getSource(PLANTS_SOURCE)) runtime.map.removeSource(PLANTS_SOURCE);
    };

    const existing = clusterRuntimeRef.current;
    if (existing && existing.signature === signature) {
      // Состав статусов прежний: просто подменяем данные. Кеш маркеров сбрасываем —
      // cluster_id в новых данных может означать совсем другой кластер.
      const source = map.getSource(PLANTS_SOURCE) as GeoJSONSource | undefined;
      if (source) {
        for (const marker of existing.markersOnScreen.values()) marker.remove();
        existing.markers.clear();
        existing.markersOnScreen.clear();
        void source.setData(collection);
      }
    } else {
      if (existing) teardownRuntime(existing);

      const clusterProperties: Record<string, unknown> = {};
      for (const [index, def] of statusDefs.entries()) {
        // Отдельный счётчик на каждый статус: сколько точек этого статуса в кластере.
        clusterProperties[def.countProp] = ["+", ["case", ["==", ["get", "statusIndex"], index], 1, 0]];
      }

      const runtime: ClusterRuntime = {
        map,
        signature,
        statusDefs,
        markers: new Map(),
        markersOnScreen: new Map(),
        onPointClick: () => undefined,
        onMapClick: () => undefined,
        onEnter: () => { map.getCanvas().style.cursor = "pointer"; },
        onLeave: () => { map.getCanvas().style.cursor = ""; },
        onMove: () => undefined,
        onMoveEnd: () => undefined,
        onData: () => undefined,
      };

      // Долевые счётчики обновляются в worker'е вместе с кластеризацией.
      const updateMarkers = () => {
        if (!map.getSource(PLANTS_SOURCE)) return;
        const newMarkers = new Map<number, Marker>();
        for (const feature of map.querySourceFeatures(PLANTS_SOURCE)) {
          const properties = feature.properties as ({ cluster?: boolean; cluster_id?: number } & Record<string, number>) | null;
          if (!properties?.cluster || typeof properties.cluster_id !== "number") continue;
          if (feature.geometry.type !== "Point") continue;
          const clusterId = properties.cluster_id;
          if (newMarkers.has(clusterId)) continue;
          const coordinates = feature.geometry.coordinates as [number, number];

          let marker = runtime.markers.get(clusterId);
          if (!marker) {
            const counts = statusDefs.map((def) => Number(properties[def.countProp]) || 0);
            const element = createClusterDonutElement(counts, statusDefs.map((def) => def.color));
            element.addEventListener("click", (event) => {
              // Клик по диаграмме — нативное поведение кластеров MapLibre:
              // зум до уровня, на котором этот кластер раскрывается.
              event.stopPropagation();
              popupRef.current?.popup.remove();
              const clusteredSource = map.getSource(PLANTS_SOURCE) as GeoJSONSource | undefined;
              if (!clusteredSource) return;
              void clusteredSource.getClusterExpansionZoom(clusterId)
                .then((zoom) => {
                  map.easeTo({ center: coordinates, zoom });
                })
                .catch(() => {
                  // Источник мог обновиться/удалиться во время запроса в worker —
                  // это не пользовательская ошибка, просто пропускаем устаревший клик.
                });
            });
            marker = new Marker({ element }).setLngLat(coordinates);
            runtime.markers.set(clusterId, marker);
          }
          newMarkers.set(clusterId, marker);
          if (!runtime.markersOnScreen.has(clusterId)) marker.addTo(map);
        }
        for (const [id, marker] of runtime.markersOnScreen) {
          if (!newMarkers.has(id)) marker.remove();
        }
        runtime.markersOnScreen = newMarkers;
      };

      runtime.onMove = updateMarkers;
      runtime.onMoveEnd = updateMarkers;
      runtime.onData = (event: MapSourceDataEvent | MapStyleDataEvent) => {
        if (!("sourceId" in event) || event.sourceId !== PLANTS_SOURCE || !event.isSourceLoaded) return;
        updateMarkers();
      };

      runtime.onPointClick = (event: MapLayerMouseEvent) => {
        const feature = event.features?.[0];
        if (!feature?.geometry || feature.geometry.type !== "Point") return;
        const properties = feature.properties as PlantPinProperties;
        const currentPopup = popupRef.current;
        // Повторный тап по той же точке — короткий путь в карточку. Это важно
        // на мобильной карте: не нужно целиться в маленькую ссылку внутри попапа.
        if (currentPopup?.url === properties.url && currentPopup.popup.isOpen()) {
          currentPopup.popup.remove();
          popupRef.current = null;
          navigate(properties.url);
          return;
        }
        currentPopup?.popup.remove();
        const holder = document.createElement("div");
        // Попап живёт вне React-дерева, поэтому контент монтируем отдельным root.
        const [lng, lat] = feature.geometry.coordinates;
        const popup = new Popup({ maxWidth: "280px", closeOnClick: false })
          .setLngLat([lng, lat])
          .setDOMContent(holder)
          .addTo(map);
        const root = createRoot(holder);
        root.render(<PlantPopupCard properties={properties} onOpen={() => { popup.remove(); navigate(properties.url); }} />);
        popup.on("close", () => {
          root.unmount();
          if (popupRef.current?.popup === popup) popupRef.current = null;
        });
        popupRef.current = { popup, root, url: properties.url };
      };

      runtime.onMapClick = (event: MapMouseEvent) => {
        const openPopup = popupRef.current;
        if (!openPopup || !map.getLayer(PLANTS_HIT_LAYER)) return;
        // closeOnClick у попапа выключен, чтобы повторный тап по точке не закрывал
        // попап до нашего обработчика. Поэтому пустые места карты закрываем вручную.
        const hitFeatures = map.queryRenderedFeatures(event.point, { layers: [PLANTS_HIT_LAYER] });
        if (hitFeatures.length === 0) openPopup.popup.remove();
      };

      map.addSource(PLANTS_SOURCE, {
        type: "geojson",
        data: collection,
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 50,
        clusterProperties: clusterProperties as never,
      });
      // Hit-layer лежит под видимыми точками. Прозрачная заливка не меняет
      // картинку, но слой остаётся доступным для hit-testing в MapLibre;
      // radius 22 даёт интерактивную зону 44×44 px вокруг центра.
      map.addLayer({
        id: PLANTS_HIT_LAYER,
        type: "circle",
        source: PLANTS_SOURCE,
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-radius": PLANT_HIT_RADIUS_PX,
          "circle-color": ["get", "color"],
          "circle-opacity": 0,
        },
      });
      map.addLayer({
        id: PLANTS_LAYER,
        type: "circle",
        source: PLANTS_SOURCE,
        filter: ["!", ["has", "point_count"]],
        paint: {
          // Одиночная точка всегда одного статуса — смешения нет по построению.
          "circle-radius": 9,
          "circle-color": ["get", "color"],
          "circle-opacity": 0.95,
          "circle-stroke-color": "#243b33",
          "circle-stroke-width": 2,
        },
      });

      map.on("click", PLANTS_HIT_LAYER, runtime.onPointClick);
      map.on("click", runtime.onMapClick);
      map.on("mouseenter", PLANTS_HIT_LAYER, runtime.onEnter);
      map.on("mouseleave", PLANTS_HIT_LAYER, runtime.onLeave);
      map.on("move", runtime.onMove);
      map.on("moveend", runtime.onMoveEnd);
      map.on("data", runtime.onData);
      updateMarkers();

      clusterRuntimeRef.current = runtime;
    }

    // Метки важнее стартового фолбэка: вписываем все растения в кадр.
    if (plants.length > 0) {
      const bounds = new LngLatBounds();
      for (const plant of plants) bounds.extend([plant.longitude, plant.latitude]);
      map.fitBounds(bounds, { padding: 60, maxZoom: 13 });
    }
  }, [map, plants, navigate]);

  return <IonPage>
    <IonHeader>
      <IonToolbar color="primary">
        <SectionTitle title="Зелёная карта" />
        <IonButtons slot="end"><IonButton routerLink="/plants">В кабинет</IonButton></IonButtons>
      </IonToolbar>
    </IonHeader>
    <IonContent className="ion-padding">
      <div className="public-map-page">
        <h1>Растения Новороссийска</h1>
        <p>Открытая карта растений школ. Нажмите на метку для краткого описания, повторное нажатие откроет карточку. Вход не нужен.</p>
        {query.isPending && <div role="status"><IonSpinner name="crescent" /> Загрузка карты…</div>}
        {query.isError && <PublicPlantError error={query.error} retry={() => void query.refetch()} />}
        {!query.isError && query.data && <>
          {plants.length ? <p role="status">На карте: {plants.length}</p> : (
            <EmptyState compact icon={leafOutline} title="Растений на карте пока нет">
              <p>Опубликованных растений с координатами нет. Когда школы опубликуют растения, метки появятся на карте автоматически.</p>
            </EmptyState>
          )}
          {hiddenCount > 0 && <p>Без корректных координат: {hiddenCount}. Эти растения не показаны на карте.</p>}
          <div className="public-map-legend" aria-label="Состояния растений">
            {statuses.map((status) => <PublicPlantStatus key={`${status.name}:${status.color}`} status={status} />)}
          </div>
          <section aria-label="Карта растений Новороссийска">
            <MapView key={mapVersion} className="public-plant-map" geolocate={false} onReady={setMap} onTileError={() => setTileError(true)} />
          </section>
          {tileError && <div role="status">
            <p>Не удалось загрузить часть карты OpenStreetMap. Метки и список растений доступны.</p>
            <IonButton fill="outline" onClick={() => { setTileError(false); setMapVersion((version) => version + 1); }}>
              Повторить загрузку карты
            </IonButton>
          </div>}
          {plants.length > 0 && <details className="public-map-list">
            <summary>Растения списком ({plants.length})</summary>
            <ul>{plants.map((plant) => <li key={plant.id}>
              <Link to={`/public/plants/${plant.id}`}>{plant.name}</Link> — {plant.school.name}
            </li>)}</ul>
          </details>}
        </>}
      </div>
    </IonContent>
  </IonPage>;
}
