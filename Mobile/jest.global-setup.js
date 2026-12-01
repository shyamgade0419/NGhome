// The app is used in India, and date bugs that only show east of UTC pass on a UTC machine. Run every test in IST.
module.exports = () => {
  process.env.TZ = 'Asia/Kolkata';
};
