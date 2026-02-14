import { Buffer } from 'node:buffer';

// ============================================================
// DuitKu Bot — Chart Service
// ============================================================

/**
 * Service to generate charts using QuickChart.io API.
 * 
 * We use QuickChart because:
 * 1. It has no native dependencies (unlike canvas/chartjs-node-canvas)
 * 2. It's fast and reliable
 * 3. It generates standard Chart.js charts
 */

export interface ChartData {
  label: string;
  value: number;
}

const CHART_COLORS = [
  '#FF6384', // Red
  '#36A2EB', // Blue
  '#FFCE56', // Yellow
  '#4BC0C0', // Green
  '#9966FF', // Purple
  '#FF9F40', // Orange
  '#E7E9ED', // Grey
  '#76A346', // Olive
  '#B05F6D', // Mauve
  '#8A2BE2', // BlueViolet
];

/**
 * Generate a pie chart image buffer from data.
 * 
 * @param data Array of { label, value } objects
 * @param title Chart title
 * @returns Buffer containing the PNG image
 */
export async function generatePieChart(data: ChartData[], title: string): Promise<Buffer> {
  if (!data || data.length === 0) {
    throw new Error('No data provided for chart generation');
  }

  // Calculate total for percentages
  const total = data.reduce((sum, item) => sum + item.value, 0);

  // Prepare chart config
  const chartConfig = {
    type: 'pie',
    data: {
      labels: data.map(item => item.label),
      datasets: [{
        data: data.map(item => item.value),
        backgroundColor: CHART_COLORS.slice(0, data.length),
      }]
    },
    options: {
      title: {
        display: true,
        text: title,
        fontSize: 18,
        fontColor: '#333'
      },
      legend: {
        position: 'right',
        labels: {
          fontSize: 14,
          fontColor: '#333'
        }
      },
      plugins: {
        datalabels: {
          color: '#fff',
          font: {
            weight: 'bold',
            size: 14
          },
          formatter: (value: number) => {
            const percentage = Math.round((value / total) * 100);
            return percentage > 5 ? `${percentage}%` : '';
          }
        }
      }
    }
  };

  try {
    const response = await fetch('https://quickchart.io/chart', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        width: 600,
        height: 400,
        backgroundColor: '#ffffff',
        format: 'png',
        chart: chartConfig,
      }),
    });

    if (!response.ok) {
      throw new Error(`QuickChart API error: ${response.statusText}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch (error) {
    console.error('Error generating chart:', error);
    throw new Error('Failed to generate chart image');
  }
}
