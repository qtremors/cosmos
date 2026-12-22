/**
 * Column of air towards a direction, relative to looking straight up from the ground.
 * x is the planet's radius and h the height, both in scale heights (Schüler's Chapman fit).
 */
float airColumn(float x, float h, float cosZenith) {
    float c = sqrt(x + h);
    if (cosZenith >= 0.0) return c / (c * cosZenith + 1.0) * exp(-h);
    float x0 = sqrt(1.0 - cosZenith * cosZenith) * (x + h);
    return min(2.0 * sqrt(x0) * exp(min(x - x0, 30.0)) - c / (1.0 - c * cosZenith) * exp(-h), 1e6);
}
