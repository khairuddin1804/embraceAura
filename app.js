// ======== FIREBASE CONFIG ========
const firebaseConfig = {
  apiKey: "AIzaSyDojSgXigZkJLLji5VVkKFFxfoSUPH-s7I",
  authDomain: "embraceaura-4c3ca.firebaseapp.com",
  databaseURL: "https://embraceaura-4c3ca-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "embraceaura-4c3ca",
  appId: "1:295591457751:web:495fdc2a400b5d3a909192"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.database();

// ======== ELEMENT REFERENCES ========
const tempDisplay = document.getElementById("temperatureDisplay");
const heartRateDisplay = document.getElementById("heartRateDisplay");
const stressDisplay = document.getElementById("stressLevelDisplay");
const lastUpdatedEl = document.getElementById("lastUpdated");

const tempStatus = document.getElementById("tempStatus");
let stressStatus = document.getElementById("stressStatus");
let heartRateStatus = document.getElementById("heartRateStatus");

const suggestionCard = document.getElementById("suggestionCard");

const careTemp = document.getElementById("careTemp");
const careHR = document.getElementById("careHR");
const careStress = document.getElementById("careStress");
const careUpdated = document.getElementById("careUpdated");

// ======== STATE ========
let alertCount = 0;
let highTempStart = null;
let highStressStart = null;
let highHeartRateStart = null;
let countdownTimer = null;

// 5 minutes threshold
const HIGH_TEMP_THRESHOLD = 37.8;
const HIGH_STRESS_THRESHOLD = 70;
const HIGH_HEARTRATE_THRESHOLD = 100;
const HIGH_ALERT_DURATION = 5 * 60 * 1000; // 5 minutes

// ======== CHART.JS SETUP ========
// Latest reading (from simulation or Firebase)
let latestReading = null;

// Chart buffers and config
const MAX_POINTS = 60; // keep last 60 minutes
const chartLabels = [];
const tempSeries = [];
const hrSeries = [];
const stressSeries = [];

let healthChart = null;
const healthCanvas = document.getElementById('healthChart');

if (healthCanvas && typeof Chart !== 'undefined') {
const ctx = document.getElementById("healthChart").getContext("2d");

const healthChart = new Chart(ctx, {
  type: "line",
  data: {
    labels: ["1:00", "2:00", "3:00", "4:00"], // example labels
    datasets: [
      {
        label: "Temperature",
        data: [36.5, 36.7, 36.8, 37.0],
        borderColor: "rgba(255, 99, 132, 1)",
        yAxisID: "yTemp",
      },
      {
        label: "Heart Rate",
        data: [80, 82, 78, 85],
        borderColor: "rgba(54, 162, 235, 1)",
        yAxisID: "yHeart",
      },
      {
        label: "Stress Level",
        data: [20, 25, 18, 30],
        borderColor: "rgba(255, 206, 86, 1)",
        yAxisID: "yStress",
      },
    ],
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      yTemp: {
        type: "linear",
        position: "left",
        title: {
          display: true,
          text: "Temperature (°C)",
        },
      },
      yHeart: {
        type: "linear",
        position: "right",
        title: {
          display: true,
          text: "Heart Rate (BPM)",
        },
        grid: {
          drawOnChartArea: false,
        },
      },
      yStress: {
        type: "linear",
        position: "right",
        offset: true,
        title: {
          display: true,
          text: "Stress Level",
        },
        grid: {
          drawOnChartArea: false,
        },
      },
      x: {
        title: {
          display: true,
          text: "Time",
        },
      },
    },
    plugins: {
      legend: {
        position: "top",
        labels: {
          boxWidth: 12,
          font: { size: 12 },
        },
      },
    },
    // 🔥 Responsive behavior
    onResize(chart, size) {
      if (size.width < 600) {
        // 📱 Mobile view → shorter labels, smaller font
        chart.options.scales.yTemp.title.text = "Temp";
        chart.options.scales.yHeart.title.text = "HR";
        chart.options.scales.yStress.title.text = "Stress";
        chart.options.plugins.legend.labels.font.size = 10;
      } else {
        // 🖥 Desktop view → full labels
        chart.options.scales.yTemp.title.text = "Temperature (°C)";
        chart.options.scales.yHeart.title.text = "Heart Rate (BPM)";
        chart.options.scales.yStress.title.text = "Stress Level";
        chart.options.plugins.legend.labels.font.size = 12;
      }
    },
  },
});

}


// Format time label
function formatTimeLabel(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// Add a point to the chart (safe if chart not present)
function updateHealthChart(temp, hr, stress, ts = Date.now()) {
  if (!healthChart) return; // no canvas present or Chart.js not loaded
  const label = formatTimeLabel(ts);

  chartLabels.push(label);
  tempSeries.push(Number(temp.toFixed ? temp.toFixed(1) : (Math.round(temp*10)/10)));
  hrSeries.push(Number(hr));
  stressSeries.push(Number(stress));

  // keep arrays within MAX_POINTS
  while (chartLabels.length > MAX_POINTS) {
    chartLabels.shift();
    tempSeries.shift();
    hrSeries.shift();
    stressSeries.shift();
  }

  healthChart.update('none'); // 'none' disables animation for instant update
}

// Sampler: push the latest reading every minute.
setInterval(() => {
  if (!latestReading) return;
  updateHealthChart(latestReading.temperature, latestReading.heartRate, latestReading.stressLevel, Date.now());
}, 60 * 1000); // 60s

// ======== FIREBASE LISTENER ========
// Listener for SkinTemp (Temperature)
db.ref("SkinTemp").on("value", snapshot => {
  const skinTemp = snapshot.val(); // Get the skin temperature from Firebase
  if (skinTemp !== null) {
    latestReading = {
      temperature: skinTemp,
      heartRate: latestReading?.heartRate || 80, // default heart rate if unavailable
      stressLevel: latestReading?.stressLevel || 20, // default stress level if unavailable
      timestamp: Date.now()
    };

    // Update the temperature UI with live sensor data
    updateMomDashboard(latestReading);
    updateCaregiverDashboard(latestReading);

    // Update chart instantly with live data
    if (healthChart) {
      updateHealthChart(latestReading.temperature, latestReading.heartRate, latestReading.stressLevel, latestReading.timestamp);
    }

    // Check alerts based on the latest sensor data
    checkAlerts(latestReading);
  }
});

// Listener for BPM (Heart Rate)
db.ref("BPM").on("value", snapshot => {
  const heartRate = snapshot.val(); // Get the heart rate from Firebase
  if (heartRate !== null) {
    latestReading = {
      temperature: latestReading?.temperature || 36.7, // default skin temp if unavailable
      heartRate: heartRate,
      stressLevel: latestReading?.stressLevel || 20, // default stress level if unavailable
      timestamp: Date.now()
    };

    // Update the heart rate UI with live sensor data
    updateMomDashboard(latestReading);
    updateCaregiverDashboard(latestReading);

    // Update chart instantly with live data
    if (healthChart) {
      updateHealthChart(latestReading.temperature, latestReading.heartRate, latestReading.stressLevel, latestReading.timestamp);
    }

    // Check alerts based on the latest sensor data
    checkAlerts(latestReading);
  }
});

// Listener for Stress
db.ref("Stress").on("value", snapshot => {
  const stress = snapshot.val(); // Get the stress level from Firebase
  if (stress !== null) {
    latestReading = {
      temperature: latestReading?.temperature || 36.7, // keep previous/default temperature
      heartRate: latestReading?.heartRate || 80,       // keep previous/default heart rate
      stressLevel: stress,                             // update with real stress value
      timestamp: Date.now()
    };

    // Update UI with live stress value
    updateMomDashboard(latestReading);
    updateCaregiverDashboard(latestReading);

    // Update chart instantly
    if (healthChart) {
      updateHealthChart(latestReading.temperature, latestReading.heartRate, latestReading.stressLevel, latestReading.timestamp);
    }

    // Check alerts with new stress value
    checkAlerts(latestReading);
  }
});


// ======== UPDATE UI FUNCTIONS ========
// Update the Mom's Dashboard
function updateMomDashboard(data) {
  tempDisplay.textContent = `${data.temperature.toFixed(1)} \u00B0C`;
  heartRateDisplay.textContent = `${data.heartRate} bpm`;
  stressDisplay.textContent = data.stressLevel;
  lastUpdatedEl.textContent = `Updated: ${new Date(data.timestamp).toLocaleTimeString()}`;

  tempStatus.textContent = data.temperature > HIGH_TEMP_THRESHOLD ? "High Temperature" : "Normal";
  tempStatus.classList.toggle("status-high", data.temperature > HIGH_TEMP_THRESHOLD);
  tempStatus.classList.toggle("status-normal", data.temperature <= HIGH_TEMP_THRESHOLD);
  tempStatus.classList.toggle("alert", data.temperature > HIGH_TEMP_THRESHOLD);

  stressStatus.textContent = data.stressLevel > HIGH_STRESS_THRESHOLD ? "High Stress" : "Normal";
  stressStatus.classList.toggle("status-high", data.stressLevel > HIGH_STRESS_THRESHOLD);
  stressStatus.classList.toggle("status-normal", data.stressLevel <= HIGH_STRESS_THRESHOLD);
  stressStatus.classList.toggle("alert", data.stressLevel > HIGH_STRESS_THRESHOLD);

  heartRateStatus.textContent = data.heartRate > HIGH_HEARTRATE_THRESHOLD ? "High Heart Rate" : "Normal";
  heartRateStatus.classList.toggle("status-high", data.heartRate > HIGH_HEARTRATE_THRESHOLD);
  heartRateStatus.classList.toggle("status-normal", data.heartRate <= HIGH_HEARTRATE_THRESHOLD);
  heartRateStatus.classList.toggle("alert", data.heartRate > HIGH_HEARTRATE_THRESHOLD);
}

// Update the Caregiver's Dashboard
function updateCaregiverDashboard(data) {
  careTemp.textContent = `${data.temperature.toFixed(1)} \u00B0C`;
  careHR.textContent = `${data.heartRate} bpm`;
  careStress.textContent = data.stressLevel;
  careUpdated.textContent = `Updated: ${new Date(data.timestamp).toLocaleTimeString()}`;
}

// ======== ALERT CHECKING ========
function checkAlerts(data) {
  const now = Date.now();
  const { temperature, stressLevel, heartRate } = data;

  let anyAlert = false;

  // Check if stress level is above the threshold
  if (stressLevel > HIGH_STRESS_THRESHOLD) {
    pushAlert(`Stress level above ${HIGH_STRESS_THRESHOLD}`);
    anyAlert = true;
  }

  // Check if temperature is above the threshold
  if (temperature > HIGH_TEMP_THRESHOLD) {
    pushAlert(`Temperature above ${HIGH_TEMP_THRESHOLD}\u00B0C`);
    anyAlert = true;
  }

  // Check if heart rate is above the threshold
  if (heartRate > HIGH_HEARTRATE_THRESHOLD) {
    pushAlert(`Heart rate above ${HIGH_HEARTRATE_THRESHOLD} bpm`);
    anyAlert = true;
  }

  // If any alert is triggered, show suggestions and start countdown
  if (anyAlert) {
    showSuggestions(); 
  } else {
    hideSuggestions();
  }
  updateCaregiverButton(data);





}



// ======== PUSH ALERT FUNCTION ========
function pushAlert(message) {
  console.log('Pushing alert:', message);  // Debugging: Check if this is called

  // Ensure alertBadge exists before proceeding
  const alertBadge = document.getElementById("alertBadge");
  if (!alertBadge) {
    console.error('alertBadge not found!');
    return;  // Exit if alertBadge is not found
  }

  // Increment alert count and update the badge
  alertCount++;  
  alertBadge.style.display = "inline-block";  // Ensure the alert count badge is visible
  alertBadge.textContent = alertCount;  // Update the alert count displayed

  // Ensure alertsList is found
  const alertsList = document.getElementById("alertsList");
  if (!alertsList) {
    console.error('alertsList not found!');
    return;  // Exit if alertsList is not found
  }

  // Create a new alert item
  const alertItem = document.createElement("div");
  alertItem.className = "card alert";
  alertItem.textContent = `${new Date().toLocaleTimeString()} — ${message}`;

  // Check if "No alerts yet" message exists and remove it
  const mutedText = alertsList.querySelector(".muted");
  if (mutedText) {
    mutedText.remove();  // Remove the "No alerts yet" text
  }

  // Prepend the new alert item to the alerts list
  alertsList.prepend(alertItem);

  // Always make sure the alerts section is visible when there are alerts
  alertsList.style.display = "block";  

  // Optional: Scroll to the top of the alert list for visibility
  alertsList.scrollTop = 0;
}

// ======== SIMULATION TOOL ========
// Simulate and push the latest data
function simulateData() {
  const data = {
    temperature: parseFloat(simTemp.value) || 37.0,
    heartRate: parseInt(simHeart.value) || 80,
    stressLevel: parseInt(simStress.value) || 20,
    timestamp: Date.now()
  };

  // Update latestReading with simulated data
  latestReading = {
    temperature: data.temperature,
    heartRate: data.heartRate,
    stressLevel: data.stressLevel,
    timestamp: data.timestamp
  };

  // If simPush is checked, push only to main sensor paths
  if (simPush.checked) {
    db.ref("SkinTemp").set(latestReading.temperature);
    db.ref("BPM").set(latestReading.heartRate);
    db.ref("Stress").set(latestReading.stressLevel);
  } else {
    // Local simulation only: update UI and alerts
    updateMomDashboard(latestReading);
    updateCaregiverDashboard(latestReading);
    checkAlerts(latestReading); // simulation mode
    if (healthChart) {
      updateHealthChart(
        latestReading.temperature,
        latestReading.heartRate,
        latestReading.stressLevel,
        latestReading.timestamp
      );
    }
  }
}

// Simulate 5 minutes passed with adjusted data
function simulateFiveMinutesPassed() {
  const data = {
    temperature: parseFloat(simTemp.value) || 37.0,
    heartRate: parseInt(simHeart.value) || 80,
    stressLevel: parseInt(simStress.value) || 20,
    timestamp: Date.now() - HIGH_ALERT_DURATION // Pretend this was recorded 5 min ago
  };

  // Force the simulation timers to look as if they started 5 minutes ago
  simHighTempStart = Date.now() - HIGH_ALERT_DURATION;
  simHighStressStart = Date.now() - HIGH_ALERT_DURATION;
  simHighHeartRateStart = Date.now() - HIGH_ALERT_DURATION;

  // Update the UI and latestReading (sampler will add next minute)
  updateMomDashboard(data);
  updateCaregiverDashboard(data);
  latestReading = data;

  // Add immediate chart point with the older timestamp so it appears on timeline
  if (healthChart) {
    updateHealthChart(data.temperature, data.heartRate, data.stressLevel, data.timestamp);
  }

  // Run the normal simulation alert check which will now pass
  checkAlerts(data, true);
}

function callNow() {
  alert("📞 Calling caregiver...");
  // You can integrate tel: link if on mobile:
  // window.location.href = "tel:+60123456789";
}

function updateCaregiverButton(data) {
  console.log("updateCaregiverButton called. Data:", data);
  const btn = document.getElementById("caregiverButton");
  if (!btn) return;

  const abnormal =
    data.temperature > HIGH_TEMP_THRESHOLD ||
    data.stressLevel > HIGH_STRESS_THRESHOLD ||
    data.heartRate > HIGH_HEARTRATE_THRESHOLD;

  if (abnormal) {
    btn.style.display = "block"; // show button
  } else {
    btn.style.display = "none";  // hide button
  }
}




window.simulateData = simulateData;
window.simulateFiveMinutesPassed = simulateFiveMinutesPassed;
















