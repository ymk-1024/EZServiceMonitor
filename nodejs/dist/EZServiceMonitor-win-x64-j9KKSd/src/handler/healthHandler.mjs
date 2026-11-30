import healthService from '../service/healthService.mjs';

const getHealth = (req, res) => {
    try {
        res.type('text/plain').send(healthService.getHealth());
    } catch (error) {
        console.error('Health check failed:', error.message);
        res.status(503).type('text/plain').send('Service Unavailable');
    }
};

export default { getHealth };
