#!/usr/bin/env python3
"""Jugador MPRIS falso con el nombre org.mpris.MediaPlayer2.spotify.

Es una pieza de prueba para test-pausa-sin-foco.sh: comprueba que el modo
ignora a Spotify aunque reproduzca y no tenga el foco. Escribe en el archivo
de log (argv[1]) cada Play/Pause que le llegue.
"""
import sys

from gi.repository import Gio, GLib

log_path = sys.argv[1] if len(sys.argv) > 1 else None
state = {"status": "Playing"}

INTROSPECTION = """
<node>
  <interface name="org.mpris.MediaPlayer2">
    <property name="Identity" type="s" access="read"/>
    <property name="CanQuit" type="b" access="read"/>
    <property name="CanRaise" type="b" access="read"/>
    <property name="HasTrackList" type="b" access="read"/>
    <property name="DesktopEntry" type="s" access="read"/>
    <property name="SupportedUriSchemes" type="as" access="read"/>
    <property name="SupportedMimeTypes" type="as" access="read"/>
  </interface>
  <interface name="org.mpris.MediaPlayer2.Player">
    <method name="Play"/>
    <method name="Pause"/>
    <method name="PlayPause"/>
    <property name="PlaybackStatus" type="s" access="read"/>
    <property name="LoopStatus" type="s" access="readwrite"/>
    <property name="Rate" type="d" access="readwrite"/>
    <property name="Shuffle" type="b" access="readwrite"/>
    <property name="Metadata" type="a{sv}" access="read"/>
    <property name="Volume" type="d" access="readwrite"/>
    <property name="Position" type="x" access="read"/>
    <property name="MinimumRate" type="d" access="read"/>
    <property name="MaximumRate" type="d" access="read"/>
    <property name="CanGoNext" type="b" access="read"/>
    <property name="CanGoPrevious" type="b" access="read"/>
    <property name="CanPlay" type="b" access="read"/>
    <property name="CanPause" type="b" access="read"/>
    <property name="CanSeek" type="b" access="read"/>
    <property name="CanControl" type="b" access="read"/>
  </interface>
</node>
"""


def log(text):
    if not log_path:
        return
    with open(log_path, "a", encoding="utf-8") as handle:
        handle.write(text + "\n")


def on_method(conn, sender, path, iface, method, params, invocation):
    if method == "Pause":
        state["status"] = "Paused"
        log("pause")
    elif method == "Play":
        state["status"] = "Playing"
        log("play")
    elif method == "PlayPause":
        if state["status"] == "Playing":
            state["status"] = "Paused"
            log("pause")
        else:
            state["status"] = "Playing"
            log("play")
    invocation.return_value(None)


def on_get(conn, sender, path, iface, prop):
    if iface == "org.mpris.MediaPlayer2":
        values = {
            "Identity": GLib.Variant("s", "Spotify"),
            "CanQuit": GLib.Variant("b", False),
            "CanRaise": GLib.Variant("b", False),
            "HasTrackList": GLib.Variant("b", False),
            "DesktopEntry": GLib.Variant("s", "spotify"),
            "SupportedUriSchemes": GLib.Variant("as", []),
            "SupportedMimeTypes": GLib.Variant("as", []),
        }
        return values.get(prop)
    values = {
        "PlaybackStatus": GLib.Variant("s", state["status"]),
        "LoopStatus": GLib.Variant("s", "None"),
        "Rate": GLib.Variant("d", 1.0),
        "Shuffle": GLib.Variant("b", False),
        "Metadata": GLib.Variant("a{sv}", {"xesam:title": GLib.Variant("s", "Prueba")}),
        "Volume": GLib.Variant("d", 1.0),
        "Position": GLib.Variant("x", 0),
        "MinimumRate": GLib.Variant("d", 1.0),
        "MaximumRate": GLib.Variant("d", 1.0),
        "CanGoNext": GLib.Variant("b", False),
        "CanGoPrevious": GLib.Variant("b", False),
        "CanPlay": GLib.Variant("b", True),
        "CanPause": GLib.Variant("b", True),
        "CanSeek": GLib.Variant("b", False),
        "CanControl": GLib.Variant("b", True),
    }
    return values.get(prop)


def on_set(conn, sender, path, iface, prop, value):
    return False


def on_bus(conn, name):
    node = Gio.DBusNodeInfo.new_for_xml(INTROSPECTION)
    for interface in node.interfaces:
        conn.register_object("/org/mpris/MediaPlayer2", interface, on_method, on_get, on_set)


Gio.bus_own_name(
    Gio.BusType.SESSION,
    "org.mpris.MediaPlayer2.spotify",
    Gio.BusNameOwnerFlags.NONE,
    on_bus,
    None,
    None,
)

GLib.MainLoop().run()
