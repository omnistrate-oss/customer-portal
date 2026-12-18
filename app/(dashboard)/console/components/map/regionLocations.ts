/**
 * Where each AWS region sits on the world map. The markers sit in the metropolitan area that
 * AWS names for each region, for example Ashburn in Northern Virginia for us-east-1. The label
 * is the area as AWS names it, so no marker is flagged as approximate.
 */
export type RegionLocation = {
  /** Latitude and longitude in degrees */
  lat: number;
  lon: number;
  /** The location as AWS names it */
  label: string;
  /** True when the marker shows an approximate site; the footnote on the map explains it */
  approximate: boolean;
};

export const REGION_LOCATIONS: Record<string, RegionLocation> = {
  "us-east-1": { lat: 39.0438, lon: -77.4874, label: "N. Virginia, US", approximate: false },
  "us-east-2": { lat: 39.9612, lon: -82.9988, label: "Ohio, US", approximate: false },
  "us-west-1": { lat: 37.3382, lon: -121.8863, label: "N. California, US", approximate: false },
  "us-west-2": { lat: 45.8399, lon: -119.7006, label: "Oregon, US", approximate: false },
  "ca-central-1": { lat: 45.5019, lon: -73.5674, label: "Montréal, Canada", approximate: false },
  "eu-west-1": { lat: 53.3498, lon: -6.2603, label: "Ireland", approximate: false },
  "eu-west-2": { lat: 51.5072, lon: -0.1276, label: "London, United Kingdom", approximate: false },
  "eu-central-1": { lat: 50.1109, lon: 8.6821, label: "Frankfurt, Germany", approximate: false },
  "eu-north-1": { lat: 59.3293, lon: 18.0686, label: "Stockholm, Sweden", approximate: false },
  "ap-southeast-1": { lat: 1.3521, lon: 103.8198, label: "Singapore", approximate: false },
  "ap-northeast-1": { lat: 35.6762, lon: 139.6503, label: "Tokyo, Japan", approximate: false },
};

/**
 * The regions that the map always shows, in the order the console lists them. Other regions
 * appear when an offering lists them or a cluster runs there.
 */
export const MAP_REGIONS = ["us-east-1", "us-east-2", "us-west-2", "eu-west-1"];
