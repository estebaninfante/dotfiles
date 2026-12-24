#!/usr/bin/env python3
"""Tests de agentes-trabajando e idle-suspend."""

import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from importlib.machinery import SourceFileLoader
from pathlib import Path
from unittest import mock

RAIZ = Path(__file__).resolve().parents[1]
DETECTOR = RAIZ / "bin" / "agentes-trabajando"
IDLE_SUSPEND = RAIZ / "bin" / "idle-suspend"

spec = importlib.util.spec_from_loader(
    "agentes_trabajando", SourceFileLoader("agentes_trabajando", str(DETECTOR))
)
detector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(detector)


class DetectorTest(unittest.TestCase):
    def setUp(self):
        self.temporal = tempfile.TemporaryDirectory()
        self.home = Path(self.temporal.name) / "home"
        self.home.mkdir()
        self.home_original = detector.HOME
        self.ahora_original = detector.AHORA
        detector.HOME = str(self.home)
        detector.AHORA = time.time()
        detector.OCUPADOS.clear()
        detector.AVISOS.clear()

    def tearDown(self):
        detector.HOME = self.home_original
        detector.AHORA = self.ahora_original
        self.temporal.cleanup()

    def dsh(self, lineas):
        carpeta = self.home / ".dsh" / "sessions" / "--equis--" / "session-abc"
        carpeta.mkdir(parents=True, exist_ok=True)
        ruta = carpeta / "session.v4.jsonl"
        ruta.write_text("\n".join(json.dumps(x) for x in lineas) + "\n", encoding="utf-8")
        return ruta

    def test_dsh_turno_abierto(self):
        self.dsh([{"type": "turn/start"}])
        detector.revisar_dsh()
        self.assertEqual([x["agente"] for x in detector.OCUPADOS], ["dsh"])

    def test_dsh_turno_cerrado(self):
        self.dsh([{"type": "turn/start"}, {"type": "turn/end"}])
        detector.revisar_dsh()
        self.assertEqual(detector.OCUPADOS, [])

    def test_dsh_sesion_vieja_no_cuenta(self):
        self.dsh([{"type": "turn/start"}])
        detector.AHORA += 3 * 3600
        detector.revisar_dsh()
        self.assertEqual(detector.OCUPADOS, [])

    def test_pi_corriendo_y_quieto(self):
        carpeta = self.home / ".local" / "state" / "pi" / "vigia"
        carpeta.mkdir(parents=True)
        ruta = carpeta / "uno.json"
        datos = {
            "agente": "uno",
            "pid": os.getpid(),
            "estado": "ok",
            "visto": int(time.time() * 1000),
        }
        ruta.write_text(json.dumps(datos), encoding="utf-8")
        detector.revisar_pi()
        self.assertEqual(detector.OCUPADOS[0]["agente"], "pi")
        detector.OCUPADOS.clear()
        datos["estado"] = "quieto"
        ruta.write_text(json.dumps(datos), encoding="utf-8")
        detector.revisar_pi()
        self.assertEqual(detector.OCUPADOS, [])

    def test_hermes_activos(self):
        carpeta = self.home / ".hermes"
        carpeta.mkdir(parents=True)
        ruta = carpeta / "gateway_state.json"
        ruta.write_text(
            json.dumps({"pid": os.getpid(), "active_agents": 2}), encoding="utf-8"
        )
        detector.revisar_hermes()
        self.assertEqual(detector.OCUPADOS[0]["agente"], "hermes")
        detector.OCUPADOS.clear()
        ruta.write_text(
            json.dumps({"pid": os.getpid(), "active_agents": 0}), encoding="utf-8"
        )
        detector.revisar_hermes()
        self.assertEqual(detector.OCUPADOS, [])

    def test_codex_turno(self):
        carpeta = self.home / ".codex" / "sessions" / "2026" / "12"
        carpeta.mkdir(parents=True)
        ruta = carpeta / "rollout-x.jsonl"
        eventos = [
            {"type": "event_msg", "payload": {"type": "task_started", "turn_id": "t1"}}
        ]
        ruta.write_text("\n".join(json.dumps(x) for x in eventos) + "\n", encoding="utf-8")
        with mock.patch.object(detector, "hay_proceso_de", return_value=True):
            detector.revisar_codex()
        self.assertEqual(detector.OCUPADOS[0]["agente"], "codex")
        detector.OCUPADOS.clear()
        eventos.append(
            {"type": "event_msg", "payload": {"type": "task_complete", "turn_id": "t1"}}
        )
        ruta.write_text("\n".join(json.dumps(x) for x in eventos) + "\n", encoding="utf-8")
        with mock.patch.object(detector, "hay_proceso_de", return_value=True):
            detector.revisar_codex()
        self.assertEqual(detector.OCUPADOS, [])

    def test_claude_turno(self):
        carpeta = self.home / ".claude" / "projects" / "-home"
        carpeta.mkdir(parents=True)
        ruta = carpeta / "sesion.jsonl"
        lineas = [
            {
                "type": "user",
                "timestamp": "2026-12-24T17:00:00Z",
                "message": {"role": "user", "content": "hola"},
            },
            {
                "type": "system",
                "subtype": "turn_duration",
                "timestamp": "2026-12-24T17:01:00Z",
            },
        ]
        ruta.write_text("\n".join(json.dumps(x) for x in lineas) + "\n", encoding="utf-8")
        with mock.patch.object(detector, "hay_proceso_de", return_value=True):
            detector.revisar_claude()
        self.assertEqual(detector.OCUPADOS, [])
        detector.OCUPADOS.clear()
        lineas.append(
            {
                "type": "user",
                "timestamp": "2026-12-24T17:02:00Z",
                "message": {"role": "user", "content": "otra"},
            }
        )
        ruta.write_text("\n".join(json.dumps(x) for x in lineas) + "\n", encoding="utf-8")
        with mock.patch.object(detector, "hay_proceso_de", return_value=True):
            detector.revisar_claude()
        self.assertEqual(detector.OCUPADOS[0]["agente"], "claude")

    def test_claude_job_activo(self):
        carpeta = self.home / ".claude" / "jobs" / "trabajo"
        carpeta.mkdir(parents=True)
        (carpeta / "state.json").write_text(
            json.dumps({"state": "running", "inFlight": {"tasks": 0, "queued": 0}}),
            encoding="utf-8",
        )
        detector.revisar_claude()
        self.assertEqual(detector.OCUPADOS[0]["agente"], "claude")

    def test_openclaw_run_activo(self):
        respuesta = subprocess.CompletedProcess(
            args=[],
            returncode=0,
            stdout=json.dumps({"sessions": [{"key": "k", "hasActiveRun": True}]}),
            stderr="",
        )
        with (
            mock.patch.object(detector.shutil, "which", return_value="/bin/openclaw"),
            mock.patch.object(detector, "hay_proceso_de", return_value=True),
            mock.patch.object(detector.subprocess, "run", return_value=respuesta),
        ):
            detector.revisar_openclaw()
        self.assertEqual(detector.OCUPADOS[0]["agente"], "openclaw")

    def test_opencode_sesiones_activas(self):
        class Handler(BaseHTTPRequestHandler):
            cuerpo = {}

            def do_GET(self):
                if self.path != "/api/session/active":
                    self.send_response(404)
                    self.end_headers()
                    return
                datos = json.dumps({"data": self.__class__.cuerpo}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(datos)))
                self.end_headers()
                self.wfile.write(datos)

            def log_message(self, *_):
                pass

        servidor = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        hilo = threading.Thread(target=servidor.serve_forever, daemon=True)
        hilo.start()
        try:
            url = f"http://127.0.0.1:{servidor.server_address[1]}"
            with mock.patch.dict(os.environ, {"AGENTES_OPENCODE_URL": url}, clear=True):
                Handler.cuerpo = {"ses_uno": {}}
                detector.revisar_opencode()
                self.assertEqual(detector.OCUPADOS[0]["agente"], "opencode")
                detector.OCUPADOS.clear()
                Handler.cuerpo = {}
                detector.revisar_opencode()
                self.assertEqual(detector.OCUPADOS, [])
        finally:
            servidor.shutdown()
            servidor.server_close()

    def test_cli_codigos_de_salida(self):
        entorno = {
            "HOME": str(self.home),
            "PATH": "/usr/bin:/bin",
            "AGENTES_OPENCODE_URL": "http://127.0.0.1:9",
        }
        libre = subprocess.run(
            [sys.executable, str(DETECTOR), "--libre"],
            env=entorno,
            capture_output=True,
            text=True,
        )
        self.assertEqual(libre.returncode, 0, libre.stderr)
        self.dsh([{"type": "turn/start"}])
        ocupado = subprocess.run(
            [sys.executable, str(DETECTOR), "--libre"],
            env=entorno,
            capture_output=True,
            text=True,
        )
        self.assertEqual(ocupado.returncode, 1)
        con_agente = subprocess.run(
            [sys.executable, str(DETECTOR)],
            env=entorno,
            capture_output=True,
            text=True,
        )
        self.assertEqual(con_agente.returncode, 0)
        self.assertIn("dsh:", con_agente.stdout)


class IdleSuspendTest(unittest.TestCase):
    def setUp(self):
        self.temporal = tempfile.TemporaryDirectory()
        raiz = Path(self.temporal.name)
        self.home = raiz / "home"
        (self.home / ".local" / "bin").mkdir(parents=True)
        self.estado = self.home / ".local" / "state"
        self.estado.mkdir(parents=True)
        self.bin = raiz / "bin"
        self.bin.mkdir()
        self.llamado = raiz / "systemctl-llamado"
        self.detector = self.home / ".local" / "bin" / "agentes-trabajando"
        self.detector.write_text(
            '#!/usr/bin/env bash\nexit "${FAKE_LIBRE:-0}"\n', encoding="utf-8"
        )
        self.detector.chmod(0o755)
        systemctl = self.bin / "systemctl"
        systemctl.write_text(
            '#!/usr/bin/env bash\nprintf "%s\\n" "$*" >> "$LOG_SISTEMA"\n',
            encoding="utf-8",
        )
        systemctl.chmod(0o755)

    def tearDown(self):
        self.temporal.cleanup()

    def correr(self, libre):
        entorno = {
            "HOME": str(self.home),
            "XDG_STATE_HOME": str(self.estado),
            "PATH": f"{self.bin}:/usr/bin:/bin",
            "FAKE_LIBRE": str(libre),
            "LOG_SISTEMA": str(self.llamado),
        }
        return subprocess.run(
            ["bash", str(IDLE_SUSPEND)],
            env=entorno,
            capture_output=True,
            text=True,
        )

    def test_no_suspende_con_agentes(self):
        resultado = self.correr(1)
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertFalse(self.llamado.exists())

    def test_suspende_sin_agentes(self):
        resultado = self.correr(0)
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertTrue(self.llamado.exists())
        self.assertIn("suspend", self.llamado.read_text(encoding="utf-8"))

    def test_stay_awake_manda(self):
        indicador = self.estado / "omarchy" / "indicators" / "stay-awake"
        indicador.parent.mkdir(parents=True)
        indicador.write_text("", encoding="utf-8")
        resultado = self.correr(0)
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertFalse(self.llamado.exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
