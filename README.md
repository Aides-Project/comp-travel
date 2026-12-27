# Travel for Aides

## Overview

Organize a trip in an Aides workspace. Save plans by hand even without external services. Review transfers, overlapping reservations and missing details. Flight and transit lookups are optional and stay unavailable until the workspace host approves the source. [简体中文](README.zh-Hans.md)

## Features

- **Itinerary** keeps trips, transport legs, date-only stays, reservations, packing items and references to selected documents. Archive a trip to hide it from planning and the dashboard. Restore it to edit its items.
- The timeline orders timed entries by the actual instant. Stays follow in local date order. Undated items come last. Cancelled entries stay visible and are left out of overlap checks. A transfer time is only the gap between consecutive legs. Check terminal changes, baggage and connection requirements with the operator.
- **Next departure** shows the route, local start and minutes remaining as of the last refresh. Open it to return to Itinerary. It omits titles, file references and reservation codes.
- **Review a trip** checks a selected active trip with an explicitly approved local model. It cannot change a booking. For temporary mail comparisons, separate authorized imports, Calendar requests, Maps and Weather, see [Plan with other components](docs/collaboration.md).

## Getting started

1. Enable Travel in the intended Area. Select the correct local dataset or create an empty one. Allow trip and item reads and the edits you need. The optional document collection supports file references. No travel provider account is required.
2. Open **Itinerary → New trip**. Choose a unique name. Select **Add an item**, choose the trip and type, and enter a source such as “Manual” or “Airline receipt”. Put reservation codes in the private code field only. Never put credentials, passport numbers or payment details in a record.
3. For transport enter both locations and both complete timestamps, each with its own local UTC offset and [IANA zone](https://www.iana.org/time-zones). Use the [RFC 3339](https://www.rfc-editor.org/rfc/rfc3339) form with seconds and a numeric offset, including +00:00 for UTC. Check the offset with the operator if an hour repeats. A missing time, unknown zone or mismatched offset prevents a timed save. Stays use two local dates and no zones. A reservation may be undated. Leave dates, zones and locations blank for luggage or file references.
4. Select an item to edit it. Mark luggage Packed or change a reservation to Cancelled. Approve the exact change and check the updated record. Removal affects only the selected local item. On the dashboard, choose **Edit widgets** and select **Next departure**. The small, medium and large previews show a fictional journey without reading your itinerary. The default size is medium.

## Examples

- For a Tokyo return flight enter HND to SFO, start 2027-01-08T17:45:00+09:00 with Asia/Tokyo and end 2027-01-08T10:00:00-08:00 with America/Los_Angeles. The local arrival clock reads earlier while the flight still takes 9 hours and 15 minutes.
- Record a hotel stay from 2027-01-02 to 2027-01-08. Add its address as the destination. Select “Review a trip” and ask “What overlaps on my Tokyo trip?” Check the reported sources and missing fields. For a file, choose one document already listed for this binding. A reference does not authorize reading its contents.

## Requirements

Both clients and the workspace host need Aides 0.8.6 or later with ecosystem services v2 and native presentation 4. A paired device needs a connection to its workspace host. Working in the local itinerary requires no internet service. Use **More records** and reload to change the offsets. The editor shows up to 500 trips and 250 items per page. The timeline shows up to 200 records and Chat up to eight. A review scans at most 500 trips and 1,400 matching records. If the scan is incomplete, check individual records before making plans.

Optional [FlightAware AeroAPI](https://www.flightaware.com/commercial/aeroapi/) status requires a reviewed plan, billing, distribution rights and the flights.read grant. Personal use covers personal or academic derivatives only. Bind a key in Connections after approval. In Flight status choose the operating number, departure airport, date and zone. Add the scheduled time when needed. Confirm the cost of one page before querying. Only the number and UTC search window leave the workspace. No history, alerts or automatic retries. Check charges before retrying after an interruption.

Optional Transit departures uses GTFS Schedule and [Realtime](https://gtfs.org/documentation/realtime/reference/) from MassDOT (MBTA). No routes currently enabled. A workspace host with reviewed, licensed schedule data can check one selected route_id and stop_id for a service day (YYYYMMDD, times above 24:00 refer to the next morning). No account or itinerary data sent. Trip updates and alerts use two fixed public reads. Scheduled times remain visible during feed outages. Confirm changes with the operator. Disable the source to stop checks.

## Permissions

- Keep display access separate from local model access. Select the connector and approve each local review. No cloud model, index, vector store, automatic synchronization or background alert is requested. Optional service results stay in their own views. No payment, ticketing, cancellation or automatic calendar write is available.
- Close a source or disable a binding to stop access. Disconnect in Accounts and revoke any key with FlightAware. Removing Travel keeps the workspace records and independent documents. Manage retained data separately. After an update or rollback, review the Area, original dataset and disabled permissions before enabling anything new.
- On conflict reload and compare the latest record with your draft. If an approval result is unknown check Activity and the original item before attempting a new change. Never repeat an unconfirmed paid query.

## Development

Use Node.js 24.12 or later. Set AIDES_COMPONENT_CLI to the absolute path of cli/index.mts in the [pinned tools checkout](https://github.com/Aides-Project/components/tree/62a415fbe88026cf3556d43ffaf778fe7aac7020). Use the CLI and SDK from that same revision.

~~~sh
for step in inspect validate locales test
do
  node "$AIDES_COMPONENT_CLI" "$step" component || exit 1
done
node "$AIDES_COMPONENT_CLI" test component test/fixtures/contracts.json
node --test test/*.test.mjs
node "$AIDES_COMPONENT_CLI" publication check
node "$AIDES_COMPONENT_CLI" publication check --version 1.0.0
node "$AIDES_COMPONENT_CLI" package component dist
node "$AIDES_COMPONENT_CLI" verify dist/travel-1.0.0.zip dist/travel-1.0.0.zip.sha256
~~~

The GTFS test and offline timetable tool require Python 3 with the standard library. An authorized operator can run `python3 scripts/gtfs-slice.py GTFS_DIRECTORY ROUTE_ID STOP_ID YYYYMMDD` against a trusted extracted timetable for review. The tool is excluded from the installation and cannot enable a route.

Set AIDES_COMPONENT_RUNNER to the locally built AidesComponentRunner for the broker test. Use AIDES_TEST_TRAVEL_ARCHIVE with the verified ZIP for EcoN15ArchiveTests. Check paired installation, refusal by older clients, removal and retention in a temporary debug workspace. Preview the native views and widget in en and zh-Hans with test/fixtures/preview.json in normal mode, then empty, error and denied. Dataset v1 is new. Future migrations must copy and validate records with the original IDs and versions, recheck the source revision and keep the old version available until verification succeeds.

## Contributing

Read the [contribution guide](CONTRIBUTING.md). Use synthetic examples, update both languages and check [the changelog](CHANGELOG.md). Do not include real trip records, registration data, credentials or licensed feeds.

## License

[MIT](LICENSE). Provider content and trademarks remain subject to their respective terms.
