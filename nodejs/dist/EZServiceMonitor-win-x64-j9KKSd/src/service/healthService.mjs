import db from '../db/index.mjs';

const getHealth = () => {
    db.prepare('SELECT 1').get();
    return 'OK';
};

export default { getHealth };
