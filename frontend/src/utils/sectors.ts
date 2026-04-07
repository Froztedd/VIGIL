// Named strategic regions
const NAMED_REGIONS: { name: string; lat_min: number; lat_max: number; lon_min: number; lon_max: number }[] = [
  { name: "Strait of Hormuz",    lat_min: 24, lat_max: 28, lon_min: 54, lon_max: 58 },
  { name: "Strait of Malacca",   lat_min: 0,  lat_max: 6,  lon_min: 98, lon_max: 106 },
  { name: "Taiwan Strait",       lat_min: 22, lat_max: 27, lon_min: 116, lon_max: 122 },
  { name: "Suez Canal",          lat_min: 28, lat_max: 32, lon_min: 31, lon_max: 34 },
  { name: "Bab el-Mandeb",       lat_min: 11, lat_max: 14, lon_min: 42, lon_max: 45 },
  { name: "Black Sea",           lat_min: 40, lat_max: 47, lon_min: 27, lon_max: 42 },
  { name: "South China Sea",     lat_min: 5,  lat_max: 23, lon_min: 105, lon_max: 120 },
  { name: "Persian Gulf",        lat_min: 23, lat_max: 30, lon_min: 47, lon_max: 57 },
  { name: "Red Sea",             lat_min: 12, lat_max: 30, lon_min: 32, lon_max: 44 },
]

// Major cities / country centroids for reverse geocoding
const CITY_REGIONS: { name: string; lat: number; lon: number; radius: number }[] = [
  // Americas
  { name: "New York", lat: 40.7, lon: -74.0, radius: 3 },
  { name: "Washington DC", lat: 38.9, lon: -77.0, radius: 2 },
  { name: "Los Angeles", lat: 34.0, lon: -118.2, radius: 3 },
  { name: "Houston", lat: 29.8, lon: -95.4, radius: 2 },
  { name: "Chicago", lat: 41.9, lon: -87.6, radius: 2 },
  { name: "Mexico City", lat: 19.4, lon: -99.1, radius: 3 },
  { name: "São Paulo", lat: -23.5, lon: -46.6, radius: 3 },
  { name: "Brasília", lat: -15.8, lon: -47.9, radius: 3 },
  { name: "Buenos Aires", lat: -34.6, lon: -58.4, radius: 3 },
  { name: "Bogotá", lat: 4.7, lon: -74.1, radius: 3 },
  { name: "Caracas", lat: 10.5, lon: -66.9, radius: 3 },
  { name: "Lima", lat: -12.0, lon: -77.0, radius: 3 },
  // Europe
  { name: "London", lat: 51.5, lon: -0.1, radius: 2 },
  { name: "Paris", lat: 48.9, lon: 2.3, radius: 2 },
  { name: "Berlin", lat: 52.5, lon: 13.4, radius: 2 },
  { name: "Moscow", lat: 55.8, lon: 37.6, radius: 4 },
  { name: "Kyiv", lat: 50.4, lon: 30.5, radius: 3 },
  { name: "Istanbul", lat: 41.0, lon: 29.0, radius: 2 },
  { name: "Rome", lat: 41.9, lon: 12.5, radius: 2 },
  { name: "Madrid", lat: 40.4, lon: -3.7, radius: 2 },
  { name: "Warsaw", lat: 52.2, lon: 21.0, radius: 2 },
  { name: "Athens", lat: 38.0, lon: 23.7, radius: 2 },
  { name: "Oslo", lat: 59.9, lon: 10.7, radius: 2 },
  { name: "Stockholm", lat: 59.3, lon: 18.1, radius: 2 },
  { name: "Helsinki", lat: 60.2, lon: 24.9, radius: 2 },
  { name: "Bucharest", lat: 44.4, lon: 26.1, radius: 2 },
  // Middle East
  { name: "Tel Aviv", lat: 32.1, lon: 34.8, radius: 2 },
  { name: "Tehran", lat: 35.7, lon: 51.4, radius: 3 },
  { name: "Baghdad", lat: 33.3, lon: 44.4, radius: 3 },
  { name: "Riyadh", lat: 24.7, lon: 46.7, radius: 3 },
  { name: "Dubai", lat: 25.2, lon: 55.3, radius: 2 },
  { name: "Damascus", lat: 33.5, lon: 36.3, radius: 2 },
  { name: "Sana'a", lat: 15.4, lon: 44.2, radius: 3 },
  { name: "Kabul", lat: 34.5, lon: 69.2, radius: 3 },
  // Asia
  { name: "Beijing", lat: 39.9, lon: 116.4, radius: 3 },
  { name: "Shanghai", lat: 31.2, lon: 121.5, radius: 3 },
  { name: "Tokyo", lat: 35.7, lon: 139.7, radius: 3 },
  { name: "Seoul", lat: 37.6, lon: 127.0, radius: 2 },
  { name: "Pyongyang", lat: 39.0, lon: 125.8, radius: 2 },
  { name: "New Delhi", lat: 28.6, lon: 77.2, radius: 3 },
  { name: "Mumbai", lat: 19.1, lon: 72.9, radius: 3 },
  { name: "Islamabad", lat: 33.7, lon: 73.1, radius: 3 },
  { name: "Taipei", lat: 25.0, lon: 121.5, radius: 2 },
  { name: "Manila", lat: 14.6, lon: 121.0, radius: 2 },
  { name: "Hanoi", lat: 21.0, lon: 105.8, radius: 2 },
  { name: "Bangkok", lat: 13.8, lon: 100.5, radius: 2 },
  { name: "Singapore", lat: 1.3, lon: 103.8, radius: 2 },
  { name: "Jakarta", lat: -6.2, lon: 106.8, radius: 3 },
  { name: "Ho Chi Minh City", lat: 10.8, lon: 106.7, radius: 2 },
  // Africa
  { name: "Cairo", lat: 30.1, lon: 31.2, radius: 3 },
  { name: "Lagos", lat: 6.5, lon: 3.4, radius: 3 },
  { name: "Nairobi", lat: -1.3, lon: 36.8, radius: 3 },
  { name: "Addis Ababa", lat: 9.0, lon: 38.7, radius: 3 },
  { name: "Mogadishu", lat: 2.0, lon: 45.3, radius: 3 },
  { name: "Khartoum", lat: 15.6, lon: 32.5, radius: 3 },
  { name: "Tripoli", lat: 32.9, lon: 13.2, radius: 3 },
  { name: "Cape Town", lat: -33.9, lon: 18.4, radius: 3 },
  { name: "Johannesburg", lat: -26.2, lon: 28.0, radius: 3 },
  // Oceania
  { name: "Sydney", lat: -33.9, lon: 151.2, radius: 3 },
  { name: "Melbourne", lat: -37.8, lon: 145.0, radius: 3 },
]

// Broad country/ocean regions as final fallback
const BROAD_REGIONS: { name: string; lat_min: number; lat_max: number; lon_min: number; lon_max: number }[] = [
  { name: "North Atlantic",     lat_min: 20, lat_max: 65, lon_min: -60, lon_max: -10 },
  { name: "South Atlantic",     lat_min: -60, lat_max: 0,  lon_min: -50, lon_max: 10 },
  { name: "North Pacific",      lat_min: 20, lat_max: 65, lon_min: 140, lon_max: 180 },
  { name: "South Pacific",      lat_min: -60, lat_max: 0,  lon_min: 140, lon_max: 180 },
  { name: "Indian Ocean",       lat_min: -40, lat_max: 25, lon_min: 40, lon_max: 100 },
  { name: "Arctic",             lat_min: 65, lat_max: 90,  lon_min: -180, lon_max: 180 },
  { name: "Central Africa",     lat_min: -15, lat_max: 15, lon_min: 10, lon_max: 40 },
  { name: "West Africa",        lat_min: 0,  lat_max: 20, lon_min: -20, lon_max: 10 },
  { name: "East Africa",        lat_min: -15, lat_max: 15, lon_min: 30, lon_max: 52 },
  { name: "Southern Africa",    lat_min: -35, lat_max: -15, lon_min: 15, lon_max: 40 },
  { name: "Central Asia",       lat_min: 35, lat_max: 55, lon_min: 50, lon_max: 80 },
  { name: "Southeast Asia",     lat_min: -10, lat_max: 20, lon_min: 95, lon_max: 140 },
  { name: "East Asia",          lat_min: 20, lat_max: 50, lon_min: 100, lon_max: 145 },
  { name: "South Asia",         lat_min: 5,  lat_max: 35, lon_min: 65, lon_max: 100 },
  { name: "Western Europe",     lat_min: 35, lat_max: 60, lon_min: -10, lon_max: 15 },
  { name: "Eastern Europe",     lat_min: 42, lat_max: 62, lon_min: 15, lon_max: 50 },
  { name: "Scandinavia",        lat_min: 55, lat_max: 72, lon_min: 5, lon_max: 30 },
  { name: "Middle East",        lat_min: 12, lat_max: 40, lon_min: 34, lon_max: 60 },
  { name: "North America",      lat_min: 25, lat_max: 55, lon_min: -130, lon_max: -60 },
  { name: "Central America",    lat_min: 7,  lat_max: 25, lon_min: -120, lon_max: -60 },
  { name: "South America",      lat_min: -55, lat_max: 12, lon_min: -80, lon_max: -35 },
  { name: "Australia",          lat_min: -45, lat_max: -10, lon_min: 110, lon_max: 155 },
]

export function getSectorName(lat: number, lon: number): string {
  // 1. Check named strategic regions first
  for (const region of NAMED_REGIONS) {
    if (lat >= region.lat_min && lat <= region.lat_max &&
        lon >= region.lon_min && lon <= region.lon_max) {
      return region.name
    }
  }

  // 2. Check proximity to known cities (using simple degree distance)
  let closestCity: string | null = null
  let closestDist = Infinity
  for (const city of CITY_REGIONS) {
    const dLat = lat - city.lat
    const dLon = lon - city.lon
    const dist = Math.sqrt(dLat * dLat + dLon * dLon)
    if (dist <= city.radius && dist < closestDist) {
      closestDist = dist
      closestCity = city.name
    }
  }
  if (closestCity) return closestCity

  // 3. Check broad geographic regions
  for (const region of BROAD_REGIONS) {
    if (lat >= region.lat_min && lat <= region.lat_max &&
        lon >= region.lon_min && lon <= region.lon_max) {
      return region.name
    }
  }

  // 4. Final fallback — human-readable coordinate label
  const latLabel = lat >= 0 ? `${Math.abs(lat).toFixed(1)}°N` : `${Math.abs(lat).toFixed(1)}°S`
  const lonLabel = lon >= 0 ? `${Math.abs(lon).toFixed(1)}°E` : `${Math.abs(lon).toFixed(1)}°W`
  return `${latLabel}, ${lonLabel}`
}

export function formatCoords(lat: number, lon: number): string {
  const latDir = lat >= 0 ? 'N' : 'S'
  const lonDir = lon >= 0 ? 'E' : 'W'
  const latDeg = Math.floor(Math.abs(lat))
  const latMin = Math.floor((Math.abs(lat) - latDeg) * 60)
  const lonDeg = Math.floor(Math.abs(lon))
  const lonMin = Math.floor((Math.abs(lon) - lonDeg) * 60)
  return `${latDeg}°${latMin.toString().padStart(2, '0')}'${latDir} ${lonDeg}°${lonMin.toString().padStart(2, '0')}'${lonDir}`
}
