import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Heading, Lozenge, SectionMessage, Tab, TabList, TabPanel, Tabs, Text, Stack } from '@forge/react';
import { invoke } from '@forge/bridge';
import { MODULE_TITLES, type ModuleId } from '../shared/models';

type Bootstrap = { role: string; modules: ModuleId[]; lastSync: string | null };

/** Generic placeholder view. Each member replaces their tab content with their own dashboard. */
function ModuleTab({ id }: { id: ModuleId }) {
  const [rows, setRows] = useState<any[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    invoke('getModuleSnapshot', { module: id }).then((r) => setRows(r as any[])).catch((e) => setError(String(e)));
  }, [id]);
  if (error) return <SectionMessage appearance="error" title="Could not load">{error}</SectionMessage>;
  if (!rows) return <Text>Loading…</Text>;
  return (
    <Stack space="space.100">
      <Lozenge appearance="moved">Sample data</Lozenge>
      {rows.map((r, i) => (
        <Text key={i}>{r.title ?? r.completedWork?.join('; ') ?? r.rootCauses?.join('; ') ?? r.criterionText}</Text>
      ))}
    </Stack>
  );
}

function App() {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  useEffect(() => {
    invoke('getBootstrap').then((r) => setBoot(r as Bootstrap));
  }, []);
  if (!boot) return <Text>Loading ChronoSync…</Text>;
  return (
    <Stack space="space.200">
      <Heading size="large">ChronoSync</Heading>
      <Text>Role: {boot.role}</Text>
      <Tabs id="chronosync-tabs">
        <TabList>{boot.modules.map((m) => <Tab key={m}>{MODULE_TITLES[m]}</Tab>)}</TabList>
        {boot.modules.map((m) => <TabPanel key={m}><ModuleTab id={m} /></TabPanel>)}
      </Tabs>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
