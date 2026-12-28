# Slurp all REST pages. Sorting preserves duplicates and ignores upload order.
($expected[0] | sort_by(.name)) as $local |
if ($local | length) != 7 or ($local | unique_by(.name) | length) != 7 then
  error("Invalid local release manifest")
elif length == 0 or any(.[]; type != "array") then
  error("Invalid release assets response")
else
  (add | sort_by(.name)) as $remote |
  if ($remote | map(.name)) != ($local | map(.name)) then
    error("Unexpected draft assets: \($remote | map(.name))")
  else
    all(range(7);
      . as $i | $remote[$i] as $file |
      if $file.state != "uploaded" then error("Incomplete upload: \($file.name)")
      elif $file.size != $local[$i].size then error("Size mismatch: \($file.name)")
      elif $file.digest != $local[$i].digest then error("SHA-256 mismatch: \($file.name)")
      else true end)
  end
end
