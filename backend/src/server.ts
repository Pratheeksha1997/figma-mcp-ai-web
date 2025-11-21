import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const OUTPUT_DIR = path.join(__dirname, '..', 'output');

// Ensure output directory exists
if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

import { parseFigmaNodes } from './figma-parser.js';
import type { FigmaNode } from './figma-parser.js';
import { generateDesignTokens } from './tokens-generator.js';
import { generateCode } from './code-generator.js';
import { generateSOP } from './sop-generator.js';
import {
  analyzeLayers,
  detectComponents,
  generateNamingSuggestions,
  generateAccessibilityReport,
} from './mcp-agent.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '50mb' }));

app.use((req, res, next) => {
  console.log('Incoming request:', req.method, req.path);
  next();
});

app.get('/health', (req, res) => {
  console.log('Health check requested');
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.post('/analyse-design', async (req, res) => {
  const sessionId = `session-${Date.now()}`;
  
  try {
    console.log('Analysis started');
    console.log('Analyze design request received, node count:', req.body.nodes?.length || 0);

    const nodes: FigmaNode[] = req.body.nodes || [];
    
    if (nodes.length === 0) {
      console.warn('No nodes provided in request');
      return res.status(400).json({
        success: false,
        error: 'No Figma nodes provided',
        sessionId,
      });
    }

    console.log('1. Parsing Figma nodes');
    const parsedDesign = parseFigmaNodes(nodes);
    
    console.log('2. Running AI analysis');
    const [analysis, components, namingSuggestions] = await Promise.all([
      analyzeLayers(nodes, parsedDesign),
      detectComponents(nodes),
      generateNamingSuggestions(nodes),
    ]);

    console.log('3. Generating design tokens');
    const tokens = generateDesignTokens(parsedDesign);
    
    console.log('4. Generating code');
    const code = generateCode(nodes, tokens);
    
    console.log('5. Generating accessibility report');
    const accessibilityReport = await generateAccessibilityReport(nodes, tokens);
    
    console.log('6. Generating SOP document');
    const sop = generateSOP(tokens);

    const result = {
      success: true,
      sessionId,
      timestamp: new Date().toISOString(),
      analysis: {
        summary: analysis.summary,
        recommendations: analysis.recommendations,
        issues: analysis.issues,
        strengths: analysis.strengths,
      },
      components,
      namingSuggestions,
      tokens,
      code: {
        reactComponent: code.reactComponent,
        tailwindConfig: code.tailwindConfig,
        componentExample: code.componentExample,
      },
      accessibility: accessibilityReport,
      sop: {
        versionControl: sop.versionControl,
        namingRules: sop.namingRules,
        designToDevSteps: sop.designToDevSteps,
        complianceNotes: sop.complianceNotes,
        fullDocument: sop.fullDocument,
      },
    };

    console.log('Analysis completed successfully');
    
    // Save results to files
    const outputPath = path.join(OUTPUT_DIR, sessionId);
    if (!fs.existsSync(outputPath)) {
      fs.mkdirSync(outputPath, { recursive: true });
    }
    
    try {
      // Save complete results as JSON
      fs.writeFileSync(
        path.join(outputPath, 'analysis-results.json'),
        JSON.stringify(result, null, 2),
        'utf-8'
      );
      
      // Save design tokens
      fs.writeFileSync(
        path.join(outputPath, 'design-tokens.json'),
        JSON.stringify(tokens, null, 2),
        'utf-8'
      );
      
      // Save React component
      fs.writeFileSync(
        path.join(outputPath, 'Component.tsx'),
        code.reactComponent,
        'utf-8'
      );
      
      // Save Tailwind config
      fs.writeFileSync(
        path.join(outputPath, 'tailwind.config.js'),
        code.tailwindConfig,
        'utf-8'
      );
      
      // Save component example
      fs.writeFileSync(
        path.join(outputPath, 'ExampleComponent.tsx'),
        code.componentExample,
        'utf-8'
      );
      
      // Save SOP document as markdown
      fs.writeFileSync(
        path.join(outputPath, 'SOP.md'),
        sop.fullDocument,
        'utf-8'
      );
      
      // Save accessibility report
      fs.writeFileSync(
        path.join(outputPath, 'accessibility-report.json'),
        JSON.stringify(accessibilityReport, null, 2),
        'utf-8'
      );
      
      // Save components list
      fs.writeFileSync(
        path.join(outputPath, 'components.json'),
        JSON.stringify(components, null, 2),
        'utf-8'
      );
      
      // Save naming suggestions
      fs.writeFileSync(
        path.join(outputPath, 'naming-suggestions.json'),
        JSON.stringify(namingSuggestions, null, 2),
        'utf-8'
      );
      
      console.log(`Results saved to: ${outputPath}`);
      
      // Add output path to response
      result.outputPath = outputPath;
      result.files = {
        analysisResults: 'analysis-results.json',
        designTokens: 'design-tokens.json',
        reactComponent: 'Component.tsx',
        tailwindConfig: 'tailwind.config.js',
        componentExample: 'ExampleComponent.tsx',
        sop: 'SOP.md',
        accessibilityReport: 'accessibility-report.json',
        components: 'components.json',
        namingSuggestions: 'naming-suggestions.json',
      };
    } catch (fileError) {
      console.error('Error saving files:', fileError);
      // Continue even if file saving fails
    }
    
    res.json(result);
  } catch (error) {
    console.error('Error during analysis:', error instanceof Error ? error.message : String(error));

    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      sessionId,
    });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log('Express server started');
});

