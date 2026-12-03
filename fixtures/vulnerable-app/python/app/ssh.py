import paramiko


def deploy_key():
    key = paramiko.RSAKey.generate(bits=2048)  # pqe-expect: ssh-rsa@high
    return key
