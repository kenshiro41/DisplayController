# Display Controller

Tauri desktop application for DDC/CI external monitors on Windows. macOS is outside the current supported scope. Enable DDC/CI in the monitor OSD. Some adapters, docks, graphics drivers, and monitor inputs block DDC.

- Identify displays using the arrangement and numbered overlay. Assign a custom name.
- Input options come from the monitor's VCP 0x60 capabilities plus its current value and user-defined overrides. Add only codes confirmed for your model. Standard names are suggestions, not guarantees.
- Windows associates the logical HMONITOR with a single active monitor interface path and a single physical DDC target. Ambiguous clone/tile mappings are disabled; the device path may change on reconnection. EDID identity is best effort.
- Display information is loaded on startup and when Refresh is clicked. No background polling, focus or reconnect refetching. Refresh after plugging, unplugging or rearranging displays, or changing settings externally. Commands still re-resolve their target before writing.
- A successful write is verified where possible. Input switching can disconnect DDC, so an unverified write is not reported as confirmed. Refresh to check the actual state.
- Unsupported or unreadable controls are hidden, not disabled placeholders. Known input codes can still be configured under Settings → Custom inputs even when input discovery fails.
- Diagnostics include raw capabilities and per-feature read results. Monitor profiles are stored locally in the webview. The Windows backend uses ddc-winapi's native API directly; the ddc trait crate is only a transitive dependency.

## Development

Run `bun install --frozen-lockfile`, `bun run dev`, `bun test`, and `cargo test --locked --manifest-path src-tauri/Cargo.toml` on Windows.

## Hardware validation checklist

1. Attach two monitors, including identical models if available. Identify both, move them in OS display settings, click Refresh, and confirm position updates. Unplug one while attempting control; verify no other display changes.
2. Check actual VCP 0x60 values against the OSD for HDMI/DP/USB-C. Test missing and incorrect capabilities via a known manual override.
3. Test switching away from the host, switching back and refreshing; verify unconfirmed status when DDC becomes inaccessible.
4. Test zero brightness, non-100 maxima, unsupported controls, standard mute/unmute, rapid slider input, sleep/wake and hot-plug.
5. Confirm custom names persist across restart when a unique profile is available. Check mixed DPI and negative-coordinate layouts; mirrored displays cannot always be identified individually.

References: [ddcutil](https://www.ddcutil.com/), [MCCS input sources](https://github.com/kfix/ddcctl/blob/main/README.md#input-sources).
