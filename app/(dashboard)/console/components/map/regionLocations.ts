/**
 * Where each Nebius region sits on the world map.
 *
 * The Nebius region list (docs.nebius.com/overview/regions) names a city for us-central1
 * (Kansas City, Missouri), us-north1 (Woodbury, Minnesota) and eu-south1 (Madrid), and only a
 * country for the others. For those, the map uses the site of Nebius's published data center
 * in that country: Mäntsälä in Finland and Keflavík in Iceland, where Nebius has one site each.
 * France and the United Kingdom each have two regions and Israel has no published site, so
 * those markers sit at Nebius's published Paris (Equinix PA10, Saint-Denis) and London area
 * (Longcross Park) sites, or at central Israel, and are flagged as approximate.
 */
export type RegionLocation = {
  /** Latitude and longitude in degrees */
  lat: number;
  lon: number;
  /** The location as Nebius documents it */
  label: string;
  /** True when Nebius documents only the country and the marker shows an approximate site */
  approximate: boolean;
};

export const REGION_LOCATIONS: Record<string, RegionLocation> = {
  "us-north1": { lat: 44.9239, lon: -92.9594, label: "Woodbury, Minnesota, US", approximate: false },
  "us-central1": { lat: 39.0997, lon: -94.5786, label: "Kansas City, Missouri, US", approximate: false },
  "eu-south1": { lat: 40.4168, lon: -3.7038, label: "Madrid, Spain", approximate: false },
  "eu-north1": { lat: 60.6333, lon: 25.3167, label: "Finland", approximate: false },
  "eu-north2": { lat: 64.0049, lon: -22.5624, label: "Iceland", approximate: false },
  "eu-west1": { lat: 48.9362, lon: 2.3574, label: "France", approximate: true },
  "eu-west2": { lat: 48.9362, lon: 2.3574, label: "France", approximate: true },
  "uk-south1": { lat: 51.387, lon: -0.5946, label: "United Kingdom", approximate: true },
  "uk-south2": { lat: 51.387, lon: -0.5946, label: "United Kingdom", approximate: true },
  "me-west1": { lat: 31.95, lon: 34.85, label: "Israel", approximate: true },
};

/** The regions the plans offer, in the order the console lists them */
export const MAP_REGIONS = [
  "us-north1",
  "us-central1",
  "eu-north1",
  "eu-north2",
  "eu-west1",
  "eu-west2",
  "eu-south1",
  "uk-south1",
  "uk-south2",
  "me-west1",
];
