figma.showUI(__html__, { width: 400, height: 300 });

function serializeNode(node) {
  const serialized = {
    id: node.id,
    name: node.name,
    type: node.type,
  };

  if ('fills' in node && node.fills !== figma.mixed) {
    serialized.fills = node.fills.map(fill => {
      if (fill.type === 'SOLID') {
        return {
          type: 'SOLID',
          color: fill.color,
          opacity: fill.opacity !== undefined ? fill.opacity : 1,
        };
      }
      return fill;
    });
  }

  if ('strokes' in node && node.strokes !== figma.mixed) {
    serialized.strokes = node.strokes.map(stroke => {
      if (stroke.type === 'SOLID') {
        return {
          type: 'SOLID',
          color: stroke.color,
          opacity: stroke.opacity !== undefined ? stroke.opacity : 1,
        };
      }
      return stroke;
    });
  }

  if ('effects' in node) {
    serialized.effects = node.effects.map(effect => {
      if (effect.type === 'DROP_SHADOW' || effect.type === 'INNER_SHADOW') {
        return {
          type: effect.type,
          color: effect.color,
          opacity: effect.opacity,
        };
      }
      return effect;
    });
  }

  if ('characters' in node) {
    serialized.characters = node.characters;
  }

  if ('fontName' in node && node.fontName !== figma.mixed) {
    serialized.style = {
      fontFamily: node.fontName.family,
      fontSize: node.fontSize !== figma.mixed ? node.fontSize : 16,
      fontWeight: typeof node.fontName.style === 'string' 
        ? parseFontWeight(node.fontName.style) 
        : 400,
      lineHeight: node.lineHeight !== figma.mixed 
        ? (typeof node.lineHeight === 'object' 
          ? { value: node.lineHeight.value, unit: node.lineHeight.unit }
          : node.lineHeight)
        : node.fontSize !== figma.mixed ? node.fontSize * 1.5 : 24,
      letterSpacing: node.letterSpacing !== figma.mixed
        ? (typeof node.letterSpacing === 'object'
          ? { value: node.letterSpacing.value, unit: node.letterSpacing.unit }
          : node.letterSpacing)
        : 0,
      textCase: node.textCase !== figma.mixed ? node.textCase : undefined,
    };
  }

  if ('layoutMode' in node) {
    serialized.layoutMode = node.layoutMode;
    serialized.paddingLeft = node.paddingLeft;
    serialized.paddingRight = node.paddingRight;
    serialized.paddingTop = node.paddingTop;
    serialized.paddingBottom = node.paddingBottom;
    serialized.itemSpacing = node.itemSpacing;
  }

  if ('cornerRadius' in node) {
    if (typeof node.cornerRadius === 'number') {
      serialized.cornerRadius = node.cornerRadius;
    } else {
      serialized.cornerRadius = {
        topLeft: node.cornerRadius,
        topRight: node.cornerRadius,
        bottomLeft: node.cornerRadius,
        bottomRight: node.cornerRadius,
      };
    }
  }

  if ('width' in node) serialized.width = node.width;
  if ('height' in node) serialized.height = node.height;
  if ('x' in node) serialized.x = node.x;
  if ('y' in node) serialized.y = node.y;

  if ('children' in node && node.children.length > 0) {
    serialized.children = node.children.map(child => serializeNode(child));
  }

  return serialized;
}

function parseFontWeight(style) {
  const weightMap = {
    'Thin': 100,
    'ExtraLight': 200,
    'Light': 300,
    'Regular': 400,
    'Medium': 500,
    'SemiBold': 600,
    'Bold': 700,
    'ExtraBold': 800,
    'Black': 900,
  };
  
  for (const [key, value] of Object.entries(weightMap)) {
    if (style.includes(key)) {
      return value;
    }
  }
  return 400;
}

figma.ui.onmessage = async (msg) => {
  if (msg.type === 'analyze') {
    try {
      figma.notify('Starting analysis...');
      
      const selection = figma.currentPage.selection;
      let nodesToAnalyze = [];

      if (selection.length > 0) {
        nodesToAnalyze = selection;
        figma.notify(`Analyzing ${selection.length} selected node(s)...`);
      } else {
        nodesToAnalyze = figma.currentPage.children;
        figma.notify(`Analyzing all nodes on page...`);
      }

      if (nodesToAnalyze.length === 0) {
        figma.notify('No nodes to analyze');
        return;
      }

      const serializedNodes = nodesToAnalyze.map(node => serializeNode(node));
      
      figma.ui.postMessage({
        type: 'analysis-started',
        nodeCount: serializedNodes.length,
      });

      const response = await fetch('http://localhost:3001/analyse-design', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          nodes: serializedNodes,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Analysis failed');
      }

      const result = await response.json();
      
      figma.ui.postMessage({
        type: 'analysis-complete',
        result: result,
      });

      figma.notify(`Analysis complete! Session: ${result.sessionId}`);
    } catch (error) {
      console.error('Analysis error:', error);
      figma.notify(`Error: ${error.message}`);
      figma.ui.postMessage({
        type: 'analysis-error',
        error: error.message,
      });
    }
  }
};
