import xss from 'xss';

const test = async (req,res) => {
    res.status(200).json({status:"running",message:"running"});
}

export default {
    test
}