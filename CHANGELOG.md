# Changelog

## Unreleased

### Added

- Preview Next departure in three sizes using a sample trip without accessing your itinerary.

### Upgrade

- This source revision uses the new connectors directory and requires Aides 0.8.6 or later on the host and clients. Existing data and permissions stay unchanged.

## 1.0.0

### Added

- Organize local trips, transport, reservations, stays, packing and file references in English and Simplified Chinese.
- Check local times, transfers and overlaps. Open the itinerary from a private next-departure widget.
- Review travel plans with a selected local model. Compare temporary mail suggestions and review separate Calendar, Maps and Weather actions with the native companion.
- Check optional flight status and transit departures when a licensed host source is available.

### Security

- Require a separate decision for each local write, model review and billable lookup. Exclude booking codes and file references from the widget and trip review.

### Upgrade

- The initial dataset uses version 1. Keep the original dataset when updating. Review the selected Area, document grants and disconnected sources before enabling new operations.
