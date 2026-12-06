function [response, summary] = mc_cart(rpm, weights, damping)
  % Four slots clockwise from the top. The drive starts at t = 0 from rest.
  % Fixed apparatus: 1 kg cart, 2200 N/m effective spring, 35 mm disk radius.
  if (!isscalar(rpm) || !isfinite(rpm) || rpm < 0 || rpm > 1000 ...
      || numel(weights) != 4 || any(!isfinite(weights(:))) ...
      || any(weights(:) < 0 | weights(:) > 100) ...
      || !isscalar(damping) || !isfinite(damping) || damping < 0 || damping > 100)
    error("Enter 0–1000 rpm, 0–100 g per slot, and 0–100%% damping.");
  endif
  mass = 1;
  stiffness = 2200;
  radius = 0.035;
  viscous = 2 * (damping / 100) * sqrt(stiffness * mass);
  omega = rpm * 2*pi / 60;
  horizontal = (weights(2) - weights(4)) * radius / 1000;
  vertical = (weights(1) - weights(3)) * radius / 1000;
  % Propagate [position, velocity, cos(omega*t), sin(omega*t)] exactly over
  % each sample interval. This also handles resonance at zero damping.
  rate = [0, 1, 0, 0;
          -stiffness/mass, -viscous/mass, omega^2*horizontal/mass, omega^2*vertical/mass;
          0, 0, 0, -omega;
          0, 0, omega, 0];
  dt = 0.0025;
  transition = expm(rate * dt);
  time = (0:4000)' * dt;
  position = zeros(size(time));
  state = [0; 0; 1; 0];
  for index = 2:numel(time)
    state = transition * state;
    position(index) = 1000 * state(1);
  endfor
  response = [time, position];
  summary = [rpm / 60, max(position) - min(position), 1e6 * hypot(horizontal, vertical)];
endfunction
