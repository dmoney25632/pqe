require "openssl"

module Acme
  module Keys
    def self.identity
      OpenSSL::PKey::RSA.new(2048) # pqe-expect: rsa@high
    end

    def self.legacy_cipher
      OpenSSL::Cipher.new("aes-128-ecb") # pqe-expect: aes-ecb@high
    end
  end
end
