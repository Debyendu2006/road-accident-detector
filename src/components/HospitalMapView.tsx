import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  MapCameraChangedEvent,
  MapCameraProps,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  ExternalLink,
  Hospital,
  LocateFixed,
  Navigation,
  PhoneCall,
  Route as RouteIcon,
} from 'lucide-react';
import { GeoLocationState } from '../types/safety';

interface HospitalMapViewProps {
  location: GeoLocationState;
  onSelectPresetLocation: (loc: GeoLocationState) => void;
  onRequestLiveGps: () => void;
  gpsLoading: boolean;
}

interface HospitalPlaceItem {
  id: string;
  name: string;
  address: string;
  location: { lat: number; lng: number };
  phone: string | null;
  rating: number | null;
  openNow: boolean | null;
  googleMapsUri: string | null;
  distanceKm: number;
}

const CITY_PRESETS: Array<{ label: string; lat: number; lng: number }> = [
  { label: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
  { label: 'New Delhi', lat: 28.6139, lng: 77.209 },
  { label: 'Mumbai', lat: 19.076, lng: 72.8777 },
  { label: 'Kolkata', lat: 22.5726, lng: 88.3639 },
];

function computeHaversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function isQuotaError(err: unknown): boolean {
  const msg = String(err ?? '');
  return (
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('QuotaExceededError') ||
    msg.includes('429')
  );
}

const MAPS_API_KEY =
  import.meta.env.VITE_GOOGLE_MAPS_API_KEY ||
  (typeof __GMP_ENV_KEY__ !== 'undefined' ? __GMP_ENV_KEY__ : '');

export const HospitalMapView: React.FC<HospitalMapViewProps> = ({
  location,
  onSelectPresetLocation,
  onRequestLiveGps,
  gpsLoading,
}) => {
  const [radiusMeters, setRadiusMeters] = useState<5000 | 10000>(5000);
  const [hospitals, setHospitals] = useState<HospitalPlaceItem[]>([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const [routeSummary, setRouteSummary] = useState<{ distanceText: string; durationText: string } | null>(null);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);

  // Controlled camera state with onCameraChanged so dragging, panning, and zooming work freely
  const [cameraProps, setCameraProps] = useState<MapCameraProps>({
    center: { lat: location.lat, lng: location.lng },
    zoom: 13,
  });

  // Sync camera center only when the active search coordinates actually change
  useEffect(() => {
    setCameraProps((prev) => ({
      ...prev,
      center: { lat: location.lat, lng: location.lng },
    }));
  }, [location.lat, location.lng]);

  const handleCameraChange = useCallback((ev: MapCameraChangedEvent) => {
    setCameraProps(ev.detail);
  }, []);

  const recenterOnUser = () => {
    setCameraProps({
      center: { lat: location.lat, lng: location.lng },
      zoom: 14,
    });
  };

  const selectedHospital = useMemo(
    () => hospitals.find((h) => h.id === selectedHospitalId) ?? null,
    [hospitals, selectedHospitalId]
  );

  if (!MAPS_API_KEY) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-amber-600 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Google Maps API Key Not Loaded</h2>
        <p className="text-sm text-slate-600 max-w-lg mx-auto">
          Configure <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">VITE_GOOGLE_MAPS_API_KEY</code> or restart the dev server after Google Maps provisioning to search nearby hospitals.
        </p>
      </div>
    );
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} language="en" region="IN">
      <div className="space-y-6">
        {/* Top Toolbar */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Google Maps &amp; Places API (New)</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-slate-700">
                {location.source === 'gps' ? 'Live GPS Location' : location.label}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              Nearby Emergency Hospitals
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onRequestLiveGps}
              disabled={gpsLoading}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              {gpsLoading ? 'Locating GPS…' : 'Use My Real GPS'}
            </button>

            <button
              type="button"
              onClick={recenterOnUser}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap cursor-pointer"
            >
              Recenter Map
            </button>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setRadiusMeters(5000)}
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  radiusMeters === 5000
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                5 km
              </button>
              <button
                type="button"
                onClick={() => setRadiusMeters(10000)}
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  radiusMeters === 10000
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                10 km
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {CITY_PRESETS.map((city) => (
                <button
                  key={city.label}
                  type="button"
                  onClick={() =>
                    onSelectPresetLocation({
                      lat: city.lat,
                      lng: city.lng,
                      accuracyMeters: null,
                      speedKmh: 0,
                      source: 'fallback',
                      label: `${city.label} (Manual)`,
                    })
                  }
                  className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    location.label.startsWith(city.label)
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {city.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Map + Ranked List Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Interactive Google Map */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
            <div className="relative w-full h-[420px] lg:h-[560px]">
              <GoogleMap
                {...cameraProps}
                onCameraChanged={handleCameraChange}
                mapId="DEMO_MAP_ID"
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
                onClick={() => setSelectedHospitalId(null)}
              >
                <HospitalPlacesController
                  center={{ lat: location.lat, lng: location.lng }}
                  radiusMeters={radiusMeters}
                  selectedHospital={selectedHospital}
                  onResults={setHospitals}
                  onSelectHospitalId={setSelectedHospitalId}
                  onLoadingChange={setLoadingPlaces}
                  onError={setPlacesError}
                  onRouteSummary={setRouteSummary}
                />

                {/* Current Location Marker */}
                <AdvancedMarker
                  position={{ lat: location.lat, lng: location.lng }}
                  title="Current Vehicle Location"
                >
                  <Pin background="#0f172a" borderColor="#ffffff" glyphColor="#ffffff" />
                </AdvancedMarker>

                {/* Hospital Markers */}
                {hospitals.map((hospital) => (
                  <HospitalMarker
                    key={hospital.id}
                    hospital={hospital}
                    selected={hospital.id === selectedHospitalId}
                    onSelect={() => {
                      setSelectedHospitalId(hospital.id);
                      setCameraProps((prev) => ({
                        ...prev,
                        center: hospital.location,
                      }));
                    }}
                    onClose={() => setSelectedHospitalId(null)}
                  />
                ))}
              </GoogleMap>
            </div>

            {routeSummary && selectedHospital && (
              <div className="px-5 py-3 bg-slate-900 text-white text-xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <RouteIcon className="w-4 h-4 text-red-400" />
                  <span className="font-semibold">{selectedHospital.name}</span>
                  <span className="text-slate-300 font-mono tabular-nums">
                    · {routeSummary.distanceText} · {routeSummary.durationText} drive
                  </span>
                </div>
                <a
                  href={
                    selectedHospital.googleMapsUri ||
                    `https://www.google.com/maps/dir/?api=1&destination=${selectedHospital.location.lat},${selectedHospital.location.lng}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-red-300 hover:text-white font-semibold inline-flex items-center gap-1"
                >
                  Open Turn-by-Turn
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>

          {/* Ranked Hospital List */}
          <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  Nearest Medical Facilities
                </h2>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {hospitals.length} found
                </span>
              </div>

              {placesError && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  {placesError}
                </div>
              )}

              {loadingPlaces ? (
                <div className="space-y-3">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-20 rounded-xl bg-slate-100 animate-pulse border border-slate-200"
                    />
                  ))}
                </div>
              ) : hospitals.length === 0 ? (
                <div className="p-6 text-center border border-dashed border-slate-200 rounded-xl text-sm text-slate-500">
                  No hospitals returned within {(radiusMeters / 1000).toFixed(0)} km. Try expanding to 10 km or choosing another city preset.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto pr-1">
                  {hospitals.map((hospital) => {
                    const isSelected = hospital.id === selectedHospitalId;
                    return (
                      <div
                        key={hospital.id}
                        className={`py-3.5 px-3 rounded-xl transition-colors ${
                          isSelected ? 'bg-red-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedHospitalId(hospital.id);
                            setCameraProps((prev) => ({
                              ...prev,
                              center: hospital.location,
                            }));
                          }}
                          className="w-full text-left cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {hospital.name}
                            </span>
                            <span className="font-mono text-xs font-semibold tabular-nums text-red-700 shrink-0">
                              {hospital.distanceKm.toFixed(1)} km
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-slate-600 line-clamp-2">
                            {hospital.address}
                          </div>
                          <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
                            {hospital.openNow !== null && (
                              <span className={hospital.openNow ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                                {hospital.openNow ? 'Open now' : 'Closed'}
                              </span>
                            )}
                            {hospital.rating !== null && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  Rating {hospital.rating.toFixed(1)}
                                </span>
                              </>
                            )}
                          </div>
                        </button>

                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          {hospital.phone && (
                            <a
                              href={`tel:${hospital.phone}`}
                              className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5"
                            >
                              <PhoneCall className="w-3.5 h-3.5 text-red-600" />
                              {hospital.phone}
                            </a>
                          )}
                          <a
                            href={
                              hospital.googleMapsUri ||
                              `https://www.google.com/maps/dir/?api=1&destination=${hospital.location.lat},${hospital.location.lng}`
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[36px] px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            Directions
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
              Hospital listings come live from Google Places. Apps cannot directly alert hospital ERs without formal partnerships—call 112 or the hospital directly in emergencies.
            </div>
          </aside>
        </div>
      </div>
    </APIProvider>
  );
};

interface ControllerProps {
  center: { lat: number; lng: number };
  radiusMeters: number;
  selectedHospital: HospitalPlaceItem | null;
  onResults: (items: HospitalPlaceItem[]) => void;
  onSelectHospitalId: (id: string | null) => void;
  onLoadingChange: (loading: boolean) => void;
  onError: (err: string | null) => void;
  onRouteSummary: (summary: { distanceText: string; durationText: string } | null) => void;
}

const HospitalPlacesController: React.FC<ControllerProps> = ({
  center,
  radiusMeters,
  selectedHospital,
  onResults,
  onSelectHospitalId,
  onLoadingChange,
  onError,
  onRouteSummary,
}) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  const clearPolylines = useCallback(() => {
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
  }, []);

  // Nearby hospital search using Places API (New)
  useEffect(() => {
    if (!placesLib) return;

    let cancelled = false;
    onLoadingChange(true);
    onError(null);
    onSelectHospitalId(null);

    const searchHospitals = async () => {
      try {
        const response = await placesLib.Place.searchNearby({
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'nationalPhoneNumber',
            'regularOpeningHours',
            'rating',
            'googleMapsURI',
          ],
          locationRestriction: {
            center,
            radius: radiusMeters,
          },
          includedPrimaryTypes: ['hospital'],
          maxResultCount: 10,
          rankPreference: placesLib.SearchNearbyRankPreference.DISTANCE,
        });

        if (cancelled) return;

        const placesList = response?.places ?? [];
        const mapped: HospitalPlaceItem[] = placesList
          .filter((p) => Boolean(p.location))
          .map((p) => {
            const loc = p.location!;
            const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
            const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
            return {
              id: p.id || `${lat}-${lng}`,
              name: p.displayName || 'Hospital',
              address: p.formattedAddress || 'Address unavailable',
              location: { lat, lng },
              phone: p.nationalPhoneNumber ?? null,
              rating: typeof p.rating === 'number' ? p.rating : null,
              openNow: null,
              googleMapsUri: p.googleMapsURI ?? null,
              distanceKm: computeHaversineKm(center, { lat, lng }),
            };
          })
          .sort((a, b) => a.distanceKm - b.distanceKm);

        onResults(mapped);
      } catch (err) {
        if (cancelled) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onError('Unable to load nearby hospitals right now. Please check your network or API quota.');
        onResults([]);
      } finally {
        if (!cancelled) onLoadingChange(false);
      }
    };

    void searchHospitals();

    return () => {
      cancelled = true;
    };
  }, [placesLib, center.lat, center.lng, radiusMeters, onResults, onSelectHospitalId, onLoadingChange, onError]);

  // Compute driving route to selected hospital using Routes API
  useEffect(() => {
    clearPolylines();
    onRouteSummary(null);

    if (!routesLib || !map || !selectedHospital) return;

    let cancelled = false;

    const computeDriveRoute = async () => {
      try {
        const res = await routesLib.Route.computeRoutes({
          origin: center,
          destination: selectedHospital.location,
          travelMode: 'DRIVING',
          fields: ['path', 'distanceMeters', 'durationMillis', 'localizedValues'],
        });

        if (cancelled) return;
        const firstRoute = res?.routes?.[0];
        if (!firstRoute) return;

        const created = firstRoute.createPolylines({
          polylineOptions: {
            strokeColor: '#dc2626',
            strokeWeight: 5,
            strokeOpacity: 0.85,
          },
        });
        created.forEach((line) => line.setMap(map));
        polylinesRef.current = created;

        const distKm = firstRoute.distanceMeters ? (firstRoute.distanceMeters / 1000).toFixed(1) + ' km' : `${selectedHospital.distanceKm.toFixed(1)} km`;
        const durMin = firstRoute.durationMillis
          ? `${Math.max(1, Math.round(firstRoute.durationMillis / 60000))} min`
          : 'Est. route';

        onRouteSummary({
          distanceText: firstRoute.localizedValues?.distance || distKm,
          durationText: firstRoute.localizedValues?.duration || durMin,
        });
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      }
    };

    void computeDriveRoute();

    return () => {
      cancelled = true;
      clearPolylines();
    };
  }, [routesLib, map, center.lat, center.lng, selectedHospital, clearPolylines, onRouteSummary]);

  return null;
};

interface HospitalMarkerProps {
  hospital: HospitalPlaceItem;
  selected: boolean;
  onSelect: () => void;
  onClose: () => void;
}

const HospitalMarker: React.FC<HospitalMarkerProps> = ({
  hospital,
  selected,
  onSelect,
  onClose,
}) => {
  const [markerRef, setMarkerRef] = useState<google.maps.marker.AdvancedMarkerElement | null>(null);

  return (
    <>
      <AdvancedMarker
        ref={setMarkerRef}
        position={hospital.location}
        title={hospital.name}
        onClick={onSelect}
      >
        <Pin
          background={selected ? '#dc2626' : '#ffffff'}
          borderColor="#dc2626"
          glyphColor={selected ? '#ffffff' : '#dc2626'}
        >
          <Hospital className="w-3.5 h-3.5" />
        </Pin>
      </AdvancedMarker>

      {selected && markerRef && (
        <InfoWindow anchor={markerRef} onCloseClick={onClose} maxWidth={260}>
          <div className="p-1 text-slate-900 space-y-1.5">
            <div className="text-sm font-bold">{hospital.name}</div>
            <div className="text-xs text-slate-600">{hospital.address}</div>
            <div className="text-xs font-mono text-red-700 font-semibold">
              {hospital.distanceKm.toFixed(1)} km away
            </div>
            {hospital.phone && (
              <div className="text-xs font-medium text-slate-800">{hospital.phone}</div>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
};
