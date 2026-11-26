package com.finsync.delivery.domain;

/**
 * Geofence validator using the Haversine formula to compute geodesic distances in meters (INV-7).
 */
public final class GeofenceValidator {
    private static final double EARTH_RADIUS_METERS = 6371000.0;

    private GeofenceValidator() {}

    public static double distanceMeters(GeoPoint a, GeoPoint b) {
        if (a == null || b == null) {
            throw new IllegalArgumentException("GeoPoints cannot be null");
        }
        double dLat = Math.toRadians(b.lat() - a.lat());
        double dLng = Math.toRadians(b.lng() - a.lng());

        double sinDLat2 = Math.sin(dLat / 2.0);
        double sinDLng2 = Math.sin(dLng / 2.0);

        double h = sinDLat2 * sinDLat2 +
                Math.cos(Math.toRadians(a.lat())) * Math.cos(Math.toRadians(b.lat())) * sinDLng2 * sinDLng2;

        return 2.0 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
    }
}
