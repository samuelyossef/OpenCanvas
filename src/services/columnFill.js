import { evaluateDecisions } from "./decisionsClient";

/**
 * Column fill service - handles filling columns in spreadsheets
 * Uses decisionsClient to evaluate cell values and generate responses
 */
export const columnFill = {
  /**
   * Create a plan for filling a column
   * @param {string} rule - The rule to apply (e.g., "Classify as Urgency: Low/Medium/High/Critical")
   * @returns {Object} Plan object with questions and configuration
   */
  createPlan: (rule) => {
    // Parse the rule to extract key components
    const ruleParts = rule.split(":");
    const columnName = ruleParts[0].trim();
    const instructions = ruleParts[1]?.trim() || "";
    
    // Generate questions based on the rule
    const questions = [
      // Basic information questions
      {
        id: "info",
        type: "text",
        question: `What is the ${columnName} for this item?`,
        instruction: instructions,
      },
      
      // Confidence question
      {
        id: "confidence",
        type: "score",
        question: "How confident are you in this assessment (0-1)?",
        minValue: 0,
        maxValue: 1,
        instruction: "Rate your confidence in the assessment",
      },
      
      // Information sufficiency question
      {
        id: "sufficient",
        type: "boolean",
        question: "Is there enough information to make this assessment with confidence?",
        instruction: "Answer yes or no",
      },
    ];
    
    return {
      targetColumn: columnName,
      rule,
      questions,
      thresholds: {
        confidence: 0.5,
        margin: 0.15,
      },
      instructions: "Classifique este item considerando o contexto e as informações disponíveis.",
    };
  },

  /**
   * Evaluate a cell value using the decisions client
   * @param {string} state - The cell value as plain text
   * @param {Object} plan - The plan created by createPlan
   * @param {AbortSignal} [signal] - Abort signal for cancellation
   * @returns {Promise<Object>} Evaluation result with value, confidence, and verdict
   */
  evaluateCell: async ({ state, plan, signal }) => {
    try {
      // Call the decisions client
      const result = await evaluateDecisions({
        state,
        questions: plan.questions,
        signal,
      });
      
      // Determine the verdict based on confidence and margin
      const { confidence, margin, values } = result;
      let verdict = "confiável";
      
      // Check if confidence is below threshold
      if (confidence < plan.thresholds.confidence) {
        verdict = "precisa de humano";
      } 
      // Check for tie between top values
      else if (values.length > 1) {
        const sortedValues = [...values].sort((a, b) => b.confidence - a.confidence);
        if (sortedValues[0].confidence - sortedValues[1].confidence < plan.thresholds.margin) {
          verdict = "precisa de humano";
        }
      }
      
      return {
        value: values[0]?.value || "Não classificado",
        confidence: confidence,
        margin: margin,
        verdict,
        model: result.model,
      };
    } catch (err) {
      if (err.name === "AbortError") {
        throw new Error("Operation cancelled");
      }
      throw new Error(`Evaluation failed: ${err.message}`);
    }
  },

  /**
   * Apply the filled column to the spreadsheet
   * @param {string} content - The current spreadsheet content as Markdown
   * @param {number} columnIndex - The index of the column to fill (0-based)
   * @param {string} header - The header for the new column
   * @param {Array<Object>} values - Array of evaluation results
   * @returns {string} Updated spreadsheet content with new column
   */
  applyColumn: (content, columnIndex, header, values) => {
    // Parse the Markdown content into lines
    const lines = content.split("\n");
    
    // Find the header line and the data lines
    const headerLineIndex = lines.findIndex(line => 
      line.startsWith("|") && line.toLowerCase().includes(header.toLowerCase())
    );
    
    // If header doesn't exist, add it
    let newLines = [...lines];
    if (headerLineIndex === -1) {
      // Find where to insert the header (after the main header)
      const mainHeaderIndex = lines.findIndex(line => 
        line.startsWith("|") && !line.includes("|") && line.trim() !== ""
      );
      
      if (mainHeaderIndex !== -1) {
        // Insert new header after the main header
        newLines.splice(mainHeaderIndex + 1, 0, `| ${header} |`);
        // Add separator line
        if (mainHeaderIndex + 1 < lines.length) {
          const separatorLine = lines[mainHeaderIndex + 1];
          if (separatorLine.startsWith("|")) {
            const parts = separatorLine.split("|").map(p => p.trim());
            newLines.splice(mainHeaderIndex + 2, 0, 
              `| ${parts[0]} | ${header} | ${parts[parts.length - 1]} |`
            );
          }
        }
      } else {
        // No main header found, add at beginning
        newLines.unshift(`| ${header} |`);
        newLines.push("|---|---|");
      }
    } else {
      // Header exists, update it
      const headerLine = lines[headerLineIndex];
      const parts = headerLine.split("|").map(p => p.trim());
      if (parts.length > columnIndex + 1) {
        parts[columnIndex + 1] = header;
        newLines[headerLineIndex] = parts.join("|") + "|";
      }
    }
    
    // Add the new column values to the data rows
    const dataRows = lines.filter(line => 
      line.startsWith("|") && !line.includes(header) && line !== "|" && !line.startsWith("|---|")
    );
    
    // Add values to the data rows
    const updatedDataRows = [...dataRows];
    values.forEach((value, index) => {
      const rowIndex = index;
      if (rowIndex < updatedDataRows.length) {
        const row = updatedDataRows[rowIndex];
        const parts = row.split("|").map(p => p.trim());
        if (parts.length > columnIndex + 1) {
          parts[columnIndex + 1] = value.value;
          updatedDataRows[rowIndex] = parts.join("|") + "|";
        }
      }
    });
    
    // Replace the data rows
    newLines.splice(
      headerLineIndex + 1,
      dataRows.length,
      ...updatedDataRows
    );
    
    return newLines.join("\n");
  },
};