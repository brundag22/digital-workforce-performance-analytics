const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();
require('./db');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/kpis', require('./routes/kpis'));
app.use('/api/worklogs', require('./routes/worklogs'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/analytics', require('./routes/analytics'));
app.use('/api/notifications', require('./routes/notifications'));

app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'Digital Workforce Performance Analytics Platform' }));

const PORT = process.env.PORT || 5001;
app.listen(PORT, () => console.log(`[SERVER] Workforce Platform running at http://localhost:${PORT}`));
