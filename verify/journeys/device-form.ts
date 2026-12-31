import assert from "node:assert/strict";
import { loopbackHost } from "../device-host";
import type { Panel } from "../panel";
import type { Journey } from "../stage";
import type { StreamDeckHost } from "../stream-deck-host";
import { waitUntil } from "../wait";
import {
  addX32,
  changeAtConsole,
  configureKey,
  countSince,
  muteGroupPacket,
  pressToAlert,
  pressToState,
  x32Name,
} from "./volunteer";

const renamedX32 = "Booth X32";
const cameraName = "Camera 1";
const powerInquiry = "81090400ff";
const deadPort = 1;
const obsName = "Booth OBS";
const obsPassword = "booth-password";
const wrongPassword = "wrong-password";

function x32Profile(name: string, port: number) {
  return { kind: "x32", name, host: loopbackHost, port };
}

function obsProfile(name: string, port: number, password = obsPassword) {
  return { kind: "obs", name, host: loopbackHost, port, password };
}

async function saveObs(panel: Panel, name: string, port: number): Promise<string> {
  await panel.save();
  const line = `${name}\nOBS, ${loopbackHost}, port ${port}`;
  await waitUntil(`the list shows ${name} with no password`, async () =>
    (await panel.listedDevices()).includes(line),
  );
  await waitUntil("the form is empty again", async () => (await panel.formName()) === "");
  return `the list shows ${line.replace("\n", ": ")}`;
}

async function addObs(panel: Panel, port: number): Promise<string> {
  await panel.fillDevice({
    type: "OBS",
    name: obsName,
    host: loopbackHost,
    port,
    password: obsPassword,
  });
  return await saveObs(panel, obsName, port);
}

async function saveRejected(deck: StreamDeckHost, panel: Panel, error: RegExp): Promise<string> {
  const mark = deck.mark();
  await panel.save();
  await waitUntil("the form shows an error", async () => (await panel.formError()) !== "");
  const message = await panel.formError();
  assert.match(message, error);
  assert.equal(countSince(deck, mark, "setGlobalSettings"), 0, "The plugin saved the device");
  return `the form shows "${message}", and the plugin saved nothing`;
}

async function testToStatus(panel: Panel, name: string, status: string): Promise<string> {
  await waitUntil(`the line of ${name} shows "${status}"`, async () =>
    (await panel.connectionStatus(name)).startsWith(status),
  );
  assert.equal(await panel.isTestDisabled(name), false, "The button stays disabled");
  return `the line shows "${await panel.connectionStatus(name)}"`;
}

export const deviceFormJourneys: Journey[] = [
  {
    id: "add",
    action: "mute-group",
    async run({ deck, step, startX32, openPanel }) {
      const x32 = await startX32();
      const panel = await openPanel();
      await step("Add an X32", async () => {
        const proof = await addX32(panel, x32Name, x32.port);
        assert.deepEqual(deck.globalSettings(), { devices: [x32Profile(x32Name, x32.port)] });
        assert.deepEqual(await panel.deviceOptions(), ["Select a device", x32Name]);
        return `${proof}, and the Device dropdown offers it`;
      });
      await step("Wait for the plugin to connect", async () => {
        await waitUntil("the X32 gets /xremote", x32.hasSubscriber);
        return "the X32 got /xremote";
      });
    },
  },
  {
    id: "add-camera",
    action: "mute-group",
    async run({ deck, step, openPanel }) {
      const panel = await openPanel();
      await step("Add a PTZOptics camera with the default port", async () => {
        await panel.fillDevice({ type: "PTZOptics camera", name: cameraName, host: loopbackHost });
        await panel.screenshot("camera-form");
        await panel.save();
        const line = `${cameraName}\nPTZOptics camera, ${loopbackHost}, port 5678, visca-tcp`;
        await waitUntil("the list shows the camera", async () =>
          (await panel.listedDevices()).includes(line),
        );
        assert.deepEqual(deck.globalSettings(), {
          devices: [
            {
              kind: "ptzoptics",
              name: cameraName,
              host: loopbackHost,
              port: 5678,
              protocol: "visca-tcp",
            },
          ],
        });
        assert.deepEqual(await panel.deviceOptions(), ["No X32 device profile"]);
        return "the list shows the camera, and the Device dropdown does not offer it";
      });
    },
  },
  {
    id: "bad-host",
    action: "mute-group",
    async run({ deck, step, startX32, openPanel }) {
      const x32 = await startX32();
      const panel = await openPanel();
      await step("Save a host that starts with http://", async () => {
        await panel.fillDevice({ name: x32Name, port: x32.port });
        await panel.fillMalformedHost();
        const proof = await saveRejected(deck, panel, /^Check the host: /);
        assert.equal(await panel.formName(), x32Name, "The form lost the name");
        await panel.screenshot("bad-host");
        return proof;
      });
      await step("Correct the host and save", () => addX32(panel, x32Name, x32.port));
    },
  },
  {
    id: "duplicate-name",
    action: "mute-group",
    async run({ deck, step, startX32, openPanel }) {
      const x32 = await startX32();
      const panel = await openPanel();
      await step("Add an X32", () => addX32(panel, x32Name, x32.port));
      await step("Add a second X32 with the same name", async () => {
        await panel.fillDevice({ name: x32Name, host: loopbackHost, port: x32.port });
        const proof = await saveRejected(deck, panel, /^Each device name must be unique$/);
        assert.equal((await panel.listedDevices()).length, 1, "The list changed");
        await panel.screenshot("duplicate-name");
        return proof;
      });
    },
  },
  {
    id: "edit",
    action: "mute-group",
    async run(stage) {
      const { deck, step, startX32, openPanel } = stage;
      const firstX32 = await startX32("x32-first");
      const secondX32 = await startX32("x32-second");
      const panel = await openPanel();
      await step("Add an X32", () => addX32(panel, x32Name, firstX32.port));
      await step("Open the edit form and cancel", async () => {
        await panel.edit(x32Name);
        assert.equal(await panel.formTitle(), `Edit ${x32Name}`);
        assert.equal(await panel.formName(), x32Name);
        await panel.cancel();
        assert.equal(await panel.formTitle(), "Add a device");
        return "the form opened with the saved values, then went back to Add a device";
      });
      await step("Change the name and the port", async () => {
        await panel.edit(x32Name);
        const proof = await addX32(panel, renamedX32, secondX32.port);
        assert.deepEqual(deck.globalSettings(), {
          devices: [x32Profile(renamedX32, secondX32.port)],
        });
        return `${proof}, in place of the first entry`;
      });
      await step(`Pick ${renamedX32}, group 1, and Mute`, () =>
        configureKey(stage, panel, { device: renamedX32, group: 1, mode: "Mute" }),
      );
      await step("Press the key", async () => {
        const firstPacket = firstX32.packetCount();
        const proof = await pressToState({ deck, x32: secondX32, group: 1, state: 1 });
        assert.equal(firstX32.packetCount(), firstPacket, "The first X32 got a packet");
        return `${proof}, and no packet at the first address`;
      });
    },
  },
  {
    id: "stale-name",
    action: "mute-group",
    async run(stage) {
      const { deck, step, startX32, openPanel } = stage;
      const x32 = await startX32();
      const panel = await openPanel();
      const secondName = "Monitor X32";
      await step("Add an X32", () => addX32(panel, x32Name, x32.port));
      await step("Pick the device, group 1, and Mute", () =>
        configureKey(stage, panel, { device: x32Name, group: 1, mode: "Mute" }),
      );
      await step("Change the name of the X32", async () => {
        await panel.edit(x32Name);
        return await addX32(panel, renamedX32, x32.port);
      });
      await step("Open the panel again", async () => {
        const reopened = await openPanel();
        await waitUntil(
          `the Device dropdown shows ${renamedX32}`,
          async () => (await reopened.selected("Device")) === renamedX32,
        );
        assert.deepEqual(await reopened.deviceOptions(), [renamedX32]);
        await reopened.screenshot("stale-name");
        return `the Device dropdown shows only ${renamedX32}`;
      });
      await step("Press the key that has the old name", () =>
        pressToState({ deck, x32, group: 1, state: 1 }),
      );
      await step("Unmute the group at the console", () =>
        changeAtConsole(stage, x32, { packet: muteGroupPacket(1, 0), state: 0 }),
      );
      await step("Add a second X32 and press the key", async () => {
        const reopened = await openPanel();
        await addX32(reopened, secondName, x32.port);
        const staleOption = `${x32Name} (no device profile)`;
        assert.deepEqual(await reopened.deviceOptions(), [staleOption, renamedX32, secondName]);
        assert.equal(await reopened.selected("Device"), staleOption);
        const firstPacket = x32.packetCount();
        const proof = await pressToAlert(deck);
        assert.deepEqual(x32.writesSince(firstPacket), [], "The X32 got a write");
        return `the Device dropdown shows "${staleOption}", ${proof}, and no write at the X32`;
      });
    },
  },
  {
    id: "remove",
    action: "mute-group",
    async run(stage) {
      const { deck, step, startX32, openPanel } = stage;
      const x32 = await startX32();
      const panel = await openPanel();
      await step("Add an X32", () => addX32(panel, x32Name, x32.port));
      await step("Pick the device, group 1, and Mute", () =>
        configureKey(stage, panel, { device: x32Name, group: 1, mode: "Mute" }),
      );
      await step("Remove the X32", async () => {
        await panel.remove(x32Name);
        await waitUntil(
          "the list is empty",
          async () => (await panel.listedDevices()).length === 0,
        );
        assert.deepEqual(deck.globalSettings(), { devices: [] });
        return "the list is empty, and the saved settings hold no device";
      });
      await step("Press the key of the removed X32", async () => {
        const firstPacket = x32.packetCount();
        const proof = await pressToAlert(deck);
        assert.equal(x32.packetCount(), firstPacket, "The X32 got a packet");
        return `${proof}, and no packet at the X32`;
      });
    },
  },
  {
    id: "test-connection",
    action: "mute-group",
    async run({ step, startX32, startCamera, openPanel }) {
      const x32 = await startX32();
      const camera = await startCamera();
      const panel = await openPanel();
      const deadX32 = "Dead X32";
      await step("Add an X32, a camera, and an X32 at a dead port", async () => {
        await addX32(panel, x32Name, x32.port);
        await panel.fillDevice({
          type: "PTZOptics camera",
          name: cameraName,
          host: loopbackHost,
          port: camera.port,
        });
        await panel.save();
        await waitUntil(
          "the list shows the camera",
          async () => (await panel.listedDevices()).length === 2,
        );
        await addX32(panel, deadX32, deadPort);
        return "the list shows the three devices";
      });
      await step("Test the connection of the X32", async () => {
        const firstPacket = x32.packetCount();
        await panel.testConnection(x32Name);
        const status = `Connected to ${loopbackHost} port ${x32.port}: X32.`;
        const proof = await testToStatus(panel, x32Name, status);
        assert.deepEqual(x32.writesSince(firstPacket), [], "The X32 got a write");
        return `${proof}, and the X32 got no write`;
      });
      await step("Test the connection of the camera", async () => {
        await panel.testConnection(cameraName);
        const status = `Connected to ${loopbackHost} port ${camera.port}.`;
        const proof = await testToStatus(panel, cameraName, status);
        assert.deepEqual(camera.packets(), [powerInquiry], "The packets at the camera differ");
        return `${proof}, and the camera got only the inquiry ${powerInquiry}`;
      });
      await step("Test the connection of the X32 at the dead port", async () => {
        await panel.testConnection(deadX32);
        assert.equal(await panel.connectionStatus(deadX32), "Testing…");
        assert.equal(await panel.isTestDisabled(deadX32), true, "The button stays enabled");
        const status = `No answer from ${loopbackHost} port ${deadPort}. `;
        const proof = await testToStatus(panel, deadX32, status);
        assert.match(await panel.connectionStatus(x32Name), /^Connected to /);
        await panel.screenshot("test-connection");
        return `the line shows "Testing…" with the button disabled, then ${proof}`;
      });
    },
  },
  {
    id: "add-obs",
    action: "mute-group",
    async run({ deck, step, openPanel }) {
      const panel = await openPanel();
      await step("Add an OBS device with the default port and a password", async () => {
        await panel.fillDevice({
          type: "OBS",
          name: obsName,
          host: loopbackHost,
          password: obsPassword,
        });
        assert.equal(await panel.passwordFieldType(), "password");
        await panel.screenshot("obs-form");
        const proof = await saveObs(panel, obsName, 4455);
        assert.deepEqual(deck.globalSettings(), { devices: [obsProfile(obsName, 4455)] });
        assert.deepEqual(await panel.deviceOptions(), ["No X32 device profile"]);
        return `${proof}, the field has the type password, and the host holds the password`;
      });
      await step("Change the name of the OBS device", async () => {
        const renamedObs = "Main OBS";
        await panel.edit(obsName);
        assert.equal(await panel.formPassword(), obsPassword, "The form lost the password");
        assert.equal(await panel.passwordFieldType(), "password");
        await panel.fillDevice({ name: renamedObs });
        const proof = await saveObs(panel, renamedObs, 4455);
        assert.deepEqual(deck.globalSettings(), { devices: [obsProfile(renamedObs, 4455)] });
        return `${proof}, and the host still holds the password`;
      });
    },
  },
  {
    id: "edit-keeps-obs",
    action: "mute-group",
    async run({ deck, step, startX32, openPanel }) {
      const firstX32 = await startX32("x32-first");
      const secondX32 = await startX32("x32-second");
      const panel = await openPanel();
      await step("Add an X32 and an OBS device", async () => {
        const mixerProof = await addX32(panel, x32Name, firstX32.port);
        return `${mixerProof}, and ${await addObs(panel, 4455)}`;
      });
      await step("Change the name and the port of the X32", async () => {
        await panel.edit(x32Name);
        const proof = await addX32(panel, renamedX32, secondX32.port);
        assert.deepEqual(deck.globalSettings(), {
          devices: [x32Profile(renamedX32, secondX32.port), obsProfile(obsName, 4455)],
        });
        return `${proof}, and the host still holds the OBS device with its password`;
      });
    },
  },
  {
    id: "test-connection-obs",
    action: "mute-group",
    async run({ deck, step, startObs, openPanel, readPluginLog }) {
      const obs = await startObs(obsPassword);
      const panel = await openPanel();
      await step("Add an OBS device", () => addObs(panel, obs.port));
      await step("Test the connection of OBS", async () => {
        await panel.testConnection(obsName);
        const status = `Connected to ${loopbackHost} port ${obs.port}: OBS 30.2.2.`;
        const proof = await testToStatus(panel, obsName, status);
        await panel.screenshot("obs-connected");
        assert.equal(obs.messages().length, 1, "OBS got a request");
        return `${proof}, and OBS got only the sign-in`;
      });
      await step("Save a wrong password and test the connection", async () => {
        await panel.edit(obsName);
        await panel.fillDevice({ password: wrongPassword });
        await saveObs(panel, obsName, obs.port);
        assert.deepEqual(deck.globalSettings(), {
          devices: [obsProfile(obsName, obs.port, wrongPassword)],
        });
        await panel.testConnection(obsName);
        const status =
          "OBS refused the password. Check the password in OBS: Tools, then WebSocket Server Settings.";
        const proof = await testToStatus(panel, obsName, status);
        await panel.screenshot("obs-wrong-password");
        return proof;
      });
      await step("Stop OBS and test the connection", async () => {
        await obs.stop();
        await panel.testConnection(obsName);
        const status = `No OBS WebSocket server at ${loopbackHost} port ${obs.port}. Start OBS, and turn on the server: Tools, then WebSocket Server Settings.`;
        const proof = await testToStatus(panel, obsName, status);
        await panel.screenshot("obs-stopped");
        return proof;
      });
      await step("Read the log of the plugin", async () => {
        const pluginLog = await readPluginLog();
        assert.match(pluginLog, /Device profiles loaded/);
        for (const password of [obsPassword, wrongPassword]) {
          assert.ok(!pluginLog.includes(password), "The log holds a password");
        }
        return "the log holds no password";
      });
    },
  },
];
