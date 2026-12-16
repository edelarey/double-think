import { Router } from 'express';
import { promises as fs } from 'fs';
import { videoAnalysisPath } from '../lib/paths.js';
import { publicMessage } from '../lib/errors.js';

export const markersRouter = Router();

async function loadAnalysis(analysisId) {
  const analysisPath = videoAnalysisPath(analysisId);
  try {
    const analysisData = JSON.parse(await fs.readFile(analysisPath));
    return { analysisPath, analysisData };
  } catch {
    const err = new Error('Video analysis not found');
    err.status = 404;
    throw err;
  }
}

markersRouter.post('/markers', async (req, res) => {
  try {
    const { analysisId, timestamp, label, color } = req.body;
    if (!analysisId || timestamp === undefined) {
      return res.status(400).json({ error: 'Missing required fields: analysisId, timestamp' });
    }
    const { analysisPath, analysisData } = await loadAnalysis(analysisId);
    const marker = {
      id: `marker_${Date.now()}`,
      timestamp: parseFloat(timestamp),
      label: label || '',
      color: color || '#ff6384',
      createdAt: new Date().toISOString(),
    };
    analysisData.markers = analysisData.markers || [];
    analysisData.markers.push(marker);
    await fs.writeFile(analysisPath, JSON.stringify(analysisData, null, 2));
    res.json(marker);
  } catch (error) {
    console.error('Error adding marker:', error);
    res.status(error.status || 500).json({ error: 'Failed to add marker: ' + publicMessage(error.message) });
  }
});

markersRouter.put('/markers/:markerId', async (req, res) => {
  try {
    const { markerId } = req.params;
    const { analysisId, label, color, timestamp } = req.body;
    if (!analysisId) {
      return res.status(400).json({ error: 'Missing analysisId' });
    }
    const { analysisPath, analysisData } = await loadAnalysis(analysisId);
    const markerIndex = analysisData.markers?.findIndex((m) => m.id === markerId);
    if (markerIndex === -1 || markerIndex === undefined) {
      return res.status(404).json({ error: 'Marker not found' });
    }
    if (label !== undefined) analysisData.markers[markerIndex].label = label;
    if (color !== undefined) analysisData.markers[markerIndex].color = color;
    if (timestamp !== undefined) analysisData.markers[markerIndex].timestamp = parseFloat(timestamp);
    await fs.writeFile(analysisPath, JSON.stringify(analysisData, null, 2));
    res.json(analysisData.markers[markerIndex]);
  } catch (error) {
    console.error('Error updating marker:', error);
    res.status(error.status || 500).json({ error: 'Failed to update marker: ' + publicMessage(error.message) });
  }
});

markersRouter.delete('/markers/:markerId', async (req, res) => {
  try {
    const { markerId } = req.params;
    const { analysisId } = req.body;
    if (!analysisId) {
      return res.status(400).json({ error: 'Missing analysisId' });
    }
    const { analysisPath, analysisData } = await loadAnalysis(analysisId);
    const markerIndex = analysisData.markers?.findIndex((m) => m.id === markerId);
    if (markerIndex === -1 || markerIndex === undefined) {
      return res.status(404).json({ error: 'Marker not found' });
    }
    analysisData.markers.splice(markerIndex, 1);
    await fs.writeFile(analysisPath, JSON.stringify(analysisData, null, 2));
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting marker:', error);
    res.status(error.status || 500).json({ error: 'Failed to delete marker: ' + publicMessage(error.message) });
  }
});
