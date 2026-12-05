import React, { useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  Label,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [projectKey, setProjectKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const handleAnalyse = async () => {
    const trimmed = projectKey.trim();
    if (!trimmed) {
      setError('Please enter a Jira project key (e.g., PROJ).');
      setResult(null);
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await invoke('analyseProject', { projectKey: trimmed });
      if (!response?.ok) {
        setError(response?.error || 'Unable to analyse the project.');
      } else {
        setResult(response);
      }
    } catch (err) {
      setError(err?.message || 'Unexpected error while invoking backend.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box padding="space.200">
      <Stack space="space.200">
        <Heading as="h1">Jira Mini Analyst</Heading>
        <Text>
          Enter a Jira project key to retrieve issues and generate a deterministic project-health
          summary.
        </Text>

        <Stack space="space.100">
          <Label labelFor="project-key-input">Project Key</Label>
          <Textfield
            id="project-key-input"
            name="projectKey"
            placeholder="e.g., PROJ"
            value={projectKey}
            onChange={(e) => setProjectKey(e.target.value)}
          />
          <Box>
            <Button appearance="primary" isDisabled={loading} onClick={handleAnalyse}>
              Analyse Project
            </Button>
          </Box>
        </Stack>

        {loading && (
          <Stack space="space.100" alignInline="start">
            <Spinner size="medium" />
            <Text>Retrieving Jira issues...</Text>
          </Stack>
        )}

        {error && (
          <SectionMessage appearance="error" title="Analysis failed">
            <Text>{error}</Text>
          </SectionMessage>
        )}

        {result && (
          <Stack space="space.150">
            <Heading as="h2">Results for {result.projectKey}</Heading>

            <SectionMessage appearance="information" title="Project Health Summary">
              <Text>{result.observation}</Text>
            </SectionMessage>

            <Stack space="space.050">
              <Text>
                <Strong>Total issues retrieved:</Strong> {result.total}
              </Text>
              <Text>
                <Strong>Open:</Strong> {result.openCount}
              </Text>
              <Text>
                <Strong>In Progress:</Strong> {result.inProgressCount}
              </Text>
              <Text>
                <Strong>Done:</Strong> {result.doneCount}
              </Text>
              <Text>
                <Strong>High-priority issues:</Strong> {result.highPriorityCount}
              </Text>
            </Stack>

            <Heading as="h3">High-Priority Issues</Heading>
            {result.highPriorityIssues.length === 0 ? (
              <Text>No high-priority issues found.</Text>
            ) : (
              <Stack space="space.050">
                {result.highPriorityIssues.map((issue) => (
                  <Text key={issue.key}>
                    <Strong>{issue.key}</Strong> ({issue.priority}): {issue.summary}
                  </Text>
                ))}
              </Stack>
            )}
          </Stack>
        )}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
